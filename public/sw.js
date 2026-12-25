const version = 'hafizati-v9';
const paths = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './manifest.webmanifest',
  ...[
    'icons.svg',
    'icon16.png',
    'icon32.png',
    'icon180.png',
    'icon192.png',
    'icon512.png',
    'icon-maskable-192.png',
    'icon-maskable-512.png',
    'Ale600.woff2',
    'Ale700.woff2',
    'IBM400.woff2',
    'IBM500.woff2',
    'IBM600.woff2',
  ].map((name) => './assets/' + name),
];
const urls = new Set(paths.map((path) => new URL(path, self.location.href).href));
const manifestUrl = new URL('./manifest.webmanifest', self.location.href);
const scriptUrl = new URL('./app.js', self.location.href);
const readyManifest = new URL('?receiver=9', manifestUrl);

async function verifyReceiver(cache) {
  const [page, script, file] = await Promise.all([
    cache.match(new URL('./', self.location.href).href),
    cache.match(scriptUrl.href), cache.match(manifestUrl.href),
  ]);
  if (![page, script, file].every((res) => res?.ok && !res.redirected))
    throw new Error('Incomplete share cache');
  const manifest = await file.json();
  if (manifest.share_target || !(await script.text()).includes('incoming-share') ||
      !(await page.text()).includes('src="app.js"'))
    throw new Error('Mixed share assets');
  return manifest;
}

async function installReceiver() {
  const cache = await caches.open(version);
  await cache.addAll(paths.map(path => new Request(new URL(path, self.location.href), {cache: 'reload'})));
  await verifyReceiver(cache);
  await self.skipWaiting();
}

async function controlledManifest() {
  const headers = {'Cache-Control':'no-store', 'Content-Type':'application/manifest+json'};
  try {
    const manifest = await verifyReceiver(await caches.open(version));
    manifest.share_target = {
      action: './share', method: 'POST', enctype: 'multipart/form-data',
      params: {title: 'title', text: 'text', url: 'url'},
    };
    return new Response(JSON.stringify(manifest), {headers});
  } catch {
    return new Response('{}', {status:503, headers});
  }
}
self.addEventListener('install', (event) => event.waitUntil(installReceiver()));
self.addEventListener('activate', (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((name) => name.startsWith('hafizati-v') && name !== version)
            .map((name) => caches.delete(name)),
        ),
      )
      .then(() => clients.claim()),
  ),
);
// The installed worker handles the legacy GET share locally. Scope it to
// navigation to the app shell, not unrelated requests. Even a malformed share
// query is kept away from the network so the page can reject it locally.
const shell = new URL('./', self.location.href);
const sharePaths = new Set([shell.pathname, new URL('./index.html', self.location.href).pathname]);
const shareFields = ['title', 'text', 'url'];
function isLegacyShare(request) {
  if (request.method !== 'GET' || request.mode !== 'navigate') return false;
  const url = new URL(request.url);
  return url.origin === shell.origin && sharePaths.has(url.pathname) &&
    shareFields.some((field) => url.searchParams.has(field));
}
async function legacyShareShell() {
  const privateHeaders = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };
  try {
    const cache = await caches.open(version);
    // Do not forward event.request. Only the clean root can reach hosting.
    const page = await cache.match(shell.href) ||
      await fetch(shell.href, { cache: 'no-store', referrerPolicy: 'no-referrer', redirect: 'error' });
    if (page.ok) {
      const headers = new Headers(page.headers);
      // Fetch exposes a decoded body; do not retain compressed wire lengths.
      headers.delete('Content-Encoding');
      headers.delete('Content-Length');
      for (const [name, value] of Object.entries(privateHeaders)) headers.set(name, value);
      return new Response(page.body, { status: page.status, headers });
    }
  } catch {
    // Cache absent and clean shell unavailable: fail closed; never send the share query.
  }
  return new Response('افتح حافظتي مرة واحدة باتصال ناجح، ثم أعد المشاركة.', {
    status: 503, headers: { ...privateHeaders, 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' },
  });
}
const postTarget = new URL('./share', shell);
async function receivePost(request) {
  const fail = (status) => new Response('تعذّر استقبال المشاركة. افتح حافظتي ثم أعد المحاولة.', {
    status, headers: {'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer'}
  });
  if (request.mode !== 'navigate' || request.url !== postTarget.href) return fail(400);
  const type = (request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  if (!['multipart/form-data','application/x-www-form-urlencoded'].includes(type)) return fail(415);
  try {
    const reader = request.body?.getReader();
    const chunks = [];
    if (!reader) {
      // Legacy engines expose arrayBuffer but no request stream.
      // This limit is checked after buffering when Content-Length is absent.
      if (Number(request.headers.get('Content-Length')) > 262144) return fail(413);
      const body = await request.arrayBuffer();
      if (body.byteLength > 262144) return fail(413);
      chunks.push(body);
    } else {
      let size = 0;
      while (true) {
        const {done, value} = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 262144) { reader.cancel().catch(() => {}); return fail(413); }
        chunks.push(value);
      }
    }
    const data = await new Response(new Blob(chunks), {headers: {'Content-Type':request.headers.get('Content-Type')}}).formData();
    const params = new URLSearchParams();
    for (const [key,value] of data) {
      if (!shareFields.includes(key) || params.has(key) || typeof value !== 'string') return fail(400);
      params.set(key,value.replace(/\r\n?/g, "\n"));
    }
    if (!(params.get('text')?.trim() || params.get('url')?.trim())) return fail(400);
    const cache = await caches.open(version);
    if (!await cache.match(scriptUrl.href)) return fail(503);
    const page = await cache.match(shell.href);
    if (!page?.ok || page.redirected) return fail(503);
    const html = await page.text();
    if (!html.includes('</head>')) return fail(503);
    // URLSearchParams encodes non-ASCII. Base64 keeps markup out of the attribute.
    const tag = '<meta id="incoming-share" content="' + btoa(params.toString()) + '">';
    const headers = new Headers(page.headers);
    for (const key of ['content-length','content-encoding','etag','last-modified']) headers.delete(key);
    headers.set('Cache-Control','no-store');
    headers.set('Referrer-Policy','no-referrer');
    return new Response(html.replace('</head>', tag + '</head>'), {headers});
  } catch { return fail(400); }
}
self.addEventListener('fetch', (event) => {
  const target = new URL(event.request.url);
  if (event.request.method === 'GET' &&
      (target.href === manifestUrl.href || target.href === readyManifest.href)) {
    event.respondWith(controlledManifest());
    return;
  }
  // Keep the cached receiver paired with this worker even across a server rollback.
  if (event.request.method === 'GET' && target.href === scriptUrl.href) {
    event.respondWith(caches.open(version).then(async cache =>
      await cache.match(scriptUrl.href) || fetch(event.request)));
    return;
  }
  if (event.request.method === 'POST' && target.origin === shell.origin && target.pathname === postTarget.pathname) {
    event.respondWith(receivePost(event.request));
    return;
  }
  if (isLegacyShare(event.request)) {
    event.respondWith(legacyShareShell());
    return;
  }
  if (event.request.method !== 'GET' || !urls.has(event.request.url)) return;
  event.respondWith(
    caches.open(version).then(async (cache) => {
      try {
        const response = await fetch(event.request);
        if (response.ok && !response.redirected) await cache.put(event.request, response.clone());
        return response;
      } catch {
        return cache.match(event.request);
      }
    }),
  );
});
