const version = 'hafizati-v6';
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
self.addEventListener('install', (e) =>
  e.waitUntil(caches.open(version).then((cache) => cache.addAll(paths))),
);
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
self.addEventListener('fetch', (event) => {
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
