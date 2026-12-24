const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const entries = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8')).headers;
const getHeaders = (source) => Object.fromEntries(
  entries.filter((entry) => entry.source === '/(.*)' || entry.source === source)
    .flatMap((entry) => entry.headers)
    .map(({ key, value }) => [key.toLowerCase(), value]),
);

test('document policy denies unused powerful APIs without blocking same-origin copy or share', () => {
  const headers = getHeaders('/');
  const policy = headers['permissions-policy'];
  assert.ok(policy);
  for (const feature of ['camera', 'microphone', 'geolocation', 'payment', 'usb', 'display-capture'])
    assert.ok(policy.includes(feature + '=()'), feature);
  assert.match(policy, /clipboard-read=\(self\)/);
  assert.match(policy, /clipboard-write=\(self\)/);
  assert.doesNotMatch(policy, /web-share=\(\)|fullscreen=\(\)/);
  for (const source of ['/', '/index.html']) {
    const document = getHeaders(source);
    assert.equal(document['cross-origin-opener-policy'], 'same-origin');
    assert.equal(document['cross-origin-resource-policy'], 'same-origin');
    assert.equal(document['cache-control'], 'no-store');
    assert.equal(document['referrer-policy'], 'no-referrer');
  }
});

test('CORP is restricted to known runtime files, leaving OG images, web manifest and Android assetlinks public', () => {
  for (const source of ['/app.js', '/style.css', '/sw.js'])
    assert.equal(getHeaders(source)['cross-origin-resource-policy'], 'same-origin');
  for (const source of ['/assets/icon512.png', '/assets/icon-maskable-512.png', '/manifest.webmanifest', '/.well-known/assetlinks.json'])
    assert.equal(getHeaders(source)['cross-origin-resource-policy'], undefined);
  assert.equal(getHeaders('/sw.js')['cache-control'], 'no-cache, must-revalidate');
  assert.equal(getHeaders('/')['x-frame-options'], 'DENY');
});

test('new header set refreshes the app shell without touching localStorage or TWA share settings', () => {
  const worker = fs.readFileSync(path.join(root, 'public/sw.js'), 'utf8');
  assert.match(worker, /const version = 'hafizati-v7'/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'public/manifest.webmanifest'), 'utf8')).share_target.method, 'GET');
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'twa-manifest.json'), 'utf8')).shareTarget.method, 'GET');
});
