const version = 'hafizati-v2';
const paths = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './manifest.webmanifest',
  ...[
    'icons.svg',
    'logo.svg',
    'clipboard.svg',
    'icon180.png',
    'icon192.png',
    'icon512.png',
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
self.addEventListener('fetch', (event) => {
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
