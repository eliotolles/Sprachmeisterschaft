// Daniel PolyGlot shell offline. Scope = this directory (/daniel-polyglot/ when deployed there).
// Network-first for the app shell so a new deploy reaches phones immediately;
// cache is only an offline fallback. API calls are never cached.
const VERSION = '20270103-ui2';
const CACHE = `daniel-polyglot-shell-v3-${VERSION}`;
const SHELL = [
  `./?v=${VERSION}`,
  `index.html?v=${VERSION}`,
  `css/app.css?v=${VERSION}`,
  `manifest.webmanifest?v=${VERSION}`,
  `icons/icon.svg?v=${VERSION}`,
  `js/app.js?v=${VERSION}`,
  'js/app.js',
  'js/store.js',
  'js/api.js',
  'js/lessons.js',
  'js/sync.js',
  'js/views/home.js',
  'js/views/lesson.js',
  'js/views/video.js',
  'js/views/data.js',
  'js/views/learn.js',
  'js/views/reading.js',
  'js/views/skills.js',
  'data/de.js',
  'data/en.js',
  'data/zh.js',
  'data/videos/manifest.json'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Bypass HTTP cache while precaching so upgrading phones cannot refill
    // the new cache with the old shell.
    await Promise.all(SHELL.map(async path => {
      const request = new Request(path, { cache: 'reload' });
      const response = await fetch(request);
      if (!response.ok) throw new Error(`Precache failed: ${path} ${response.status}`);
      await cache.put(request, response);
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const oldKeys = keys.filter(key => key !== CACHE);
    await Promise.all(oldKeys.map(key => caches.delete(key)));
    await self.clients.claim();
    // Pages still running the old shell have no controllerchange reload code.
    // On a genuine upgrade (an old cache existed), navigate each in-scope
    // window once. This worker activates once, so this cannot loop.
    if (oldKeys.length) {
      const scope = new URL(self.registration.scope);
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      await Promise.all(windows
        .filter(client => new URL(client.url).pathname.startsWith(scope.pathname))
        .map(client => client.navigate(client.url).catch(() => null)));
    }
  })());
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.pathname.includes('/api/') || url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    try {
      // Network-first, exact URL matching: ?v= is part of the cache key.
      const response = await fetch(event.request);
      if (response.ok) {
        const cache = await caches.open(CACHE);
        await cache.put(event.request, response.clone());
      }
      return response;
    } catch (error) {
      const cached = await caches.match(event.request);
      if (cached) return cached;
      if (event.request.mode === 'navigate') {
        const shell = await caches.match(`index.html?v=${VERSION}`);
        if (shell) return shell;
      }
      throw error;
    }
  })());
});
