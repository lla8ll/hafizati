const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const app = read('public/app.js');
const shareCode = app.slice(app.indexOf('function handleSharedText()'), app.lastIndexOf('handleSharedText();'));

function runShare(search, items = []) {
  const effects = { drafts: [], commits: [], urls: [], toasts: [] };
  vm.runInNewContext(shareCode + '\nhandleSharedText();', {
    URLSearchParams, document: {getElementById: () => null},
    location: { search, pathname: '/', hash: '' },
    history: { replaceState: (...args) => effects.urls.push(args[2]) },
    items,
    uid: () => 'synthetic-id',
    commit: (next) => (effects.commits.push(next), true),
    edit: (...args) => effects.drafts.push(args),
    toast: (message) => effects.toasts.push(message),
    render: () => {},
    Date,
  });
  return effects;
}

test('incoming untrusted share creates a review draft, never a saved note, and scrubs its URL', () => {
  const effect = runShare('?title=synthetic-title&text=synthetic-text&url=https%3A%2F%2Fexample.invalid');
  assert.equal(effect.commits.length, 0);
  assert.deepEqual(effect.urls, ['/']);
  assert.equal(effect.drafts.length, 1);
  assert.equal(effect.drafts[0][0], null);
  assert.equal(effect.drafts[0][1], 'synthetic-text\nhttps://example.invalid');
  assert.equal(effect.drafts[0][3], 'synthetic-title');
  assert.match(effect.drafts[0][2], /الاستضافة/);
});

test('duplicate shares still scrub the URL and do not create another note', () => {
  const effect = runShare('?text=synthetic-text', [{ text: 'synthetic-text' }]);
  assert.deepEqual(effect.urls, ['/']);
  assert.equal(effect.commits.length, 0);
  assert.equal(effect.drafts.length, 0);
});

test('malformed, repeated or extra query fields scrub without silently creating a draft', () => {
  for (const query of ['?title=only-title', '?text=one&text=two', '?text=one&unexpected=two']) {
    const effect = runShare(query);
    assert.deepEqual(effect.urls, ['/']);
    assert.equal(effect.commits.length, 0);
    assert.equal(effect.drafts.length, 0);
  }
});

function worker({ cached = true, online = true } = {}) {
  const listeners = {};
  const network = [];
  const cache = {
    match: async (url) => cached && String(url) === 'https://app.example/' ? new Response('<html>cached app</html>', { headers: { 'Content-Type': 'text/html' } }) : undefined,
    put: async () => {},
  };
  vm.runInNewContext(read('public/sw.js'), {
    self: { location: { href: 'https://app.example/sw.js' }, addEventListener: (name, fn) => { listeners[name] = fn; } },
    URL, Set, Response, Headers, caches: { open: async () => cache },
    fetch: async (url, options) => {
      network.push({ url: String(url), options });
      if (!online) throw Error('offline');
      return new Response('<html>fresh app</html>', { headers: { 'Content-Type': 'text/html', 'Content-Encoding': 'gzip', 'Content-Length': '99' } });
    },
  });
  const handle = (url, mode = 'navigate', method = 'GET') => {
    let response;
    listeners.fetch({ request: { url, mode, method }, respondWith: (value) => { response = value; } });
    return response;
  };
  return { handle, network };
}

test('controlled legacy sharing is served offline from cached shell without forwarding its query', async () => {
  const { handle, network } = worker({ online: false });
  const result = await handle('https://app.example/?text=synthetic-legacy');
  assert.ok(result);
  assert.equal(await result.text(), '<html>cached app</html>');
  assert.equal(network.length, 0);
  assert.equal(result.headers.get('Cache-Control'), 'no-store');
  assert.equal(result.headers.get('Referrer-Policy'), 'no-referrer');
});

test('on cache miss, only a scrubbed shell URL is fetched without a Referer', async () => {
  const { handle, network } = worker({ cached: false });
  const result = await handle('https://app.example/?text=synthetic-legacy');
  assert.ok(result);
  assert.equal(await result.text(), '<html>fresh app</html>');
  assert.equal(network.length, 1);
  assert.equal(network[0].url, 'https://app.example/');
  assert.equal(network[0].options.referrerPolicy, 'no-referrer');
  assert.equal(result.headers.get('Content-Encoding'), null);
  assert.equal(result.headers.get('Content-Length'), null);
});

test('cache miss offline fails closed, never forwarding a private query', async () => {
  const { handle, network } = worker({ cached: false, online: false });
  const result = await handle('https://app.example/?text=synthetic-legacy');
  assert.ok(result);
  assert.equal(result.status, 503);
  assert.equal(network.length, 1);
  assert.equal(network[0].url, 'https://app.example/');
});

test('share interception is restricted to known navigation paths and origins', async () => {
  const { handle } = worker();
  assert.equal(handle('https://other.example/?text=synthetic-legacy'), undefined);
  assert.equal(handle('https://app.example/not-a-route?text=synthetic-legacy'), undefined);
  assert.equal(handle('https://app.example/?text=synthetic-legacy', 'cors'), undefined);
  assert.equal(handle('https://app.example/?text=synthetic-legacy', 'navigate', 'POST'), undefined);
  assert.equal(handle('https://app.example/?other=synthetic-legacy'), undefined);
});

test('deployment headers protect sensitive navigation and allow existing local app resources', () => {
  const entries = JSON.parse(read('vercel.json')).headers;
  const all = entries.find((entry) => entry.source === '/(.*)');
  assert.ok(all);
  const headers = Object.fromEntries(all.headers.map(({ key, value }) => [key.toLowerCase(), value]));
  assert.equal(headers['referrer-policy'], 'no-referrer');
  assert.equal(headers['x-content-type-options'], 'nosniff');
  assert.match(headers['content-security-policy'], /frame-ancestors 'none'/);
  assert.match(headers['content-security-policy'], /script-src 'self'/);
  assert.doesNotMatch(headers['content-security-policy'], /script-src[^;]*unsafe-inline/);
  assert.match(headers['content-security-policy'], /worker-src 'self'/);
  for (const source of ['/', '/index.html']) {
    const entry = entries.find((entry) => entry.source === source);
    assert.equal(entry?.headers.find(({ key }) => key.toLowerCase() === 'cache-control')?.value, 'no-store');
  }
});
