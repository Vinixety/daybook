// Daybook service worker: loads instantly and works offline.
// Bump VERSION whenever app files change so installed copies pick up the update.
const VERSION = 'daybook-v5';
const FONTS = 'daybook-fonts';
const SHELL = [
  './', 'index.html', 'config.js', 'manifest.webmanifest', 'css/app.css', 'css/gym.css',
  'js/main.js', 'js/app.js', 'js/util.js', 'js/ui.js', 'js/store.js', 'js/google.js', 'js/sync.js', 'js/gcal.js',
  'js/tasks.js', 'js/classes.js', 'js/goals.js', 'js/calendar.js', 'js/today.js', 'js/settings.js', 'js/gym.js', 'js/gym-data.js', 'js/native.js', 'js/signin-help.js', 'js/treats.js',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== FONTS).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === self.location.origin) {
    // The Android app download and its source code are never cached here.
    if (/\/(download|android)\//.test(url.pathname)) return;
    // Stale-while-revalidate: answer from cache at once, refresh in the background.
    e.respondWith((async () => {
      const cache = await caches.open(VERSION);
      const hit = await cache.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' ? await cache.match('index.html') : null);
      const net = fetch(req).then(res => {
        if (res.ok && res.type === 'basic') cache.put(req, res.clone());
        return res;
      }).catch(() => null);
      if (hit) { e.waitUntil(net); return hit; }
      return (await net) || new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
    })());
    return;
  }

  // Fonts are cached forever. Google sign-in and API calls always go to the network.
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith((async () => {
      const cache = await caches.open(FONTS);
      const hit = await cache.match(req);
      if (hit) return hit;
      try {
        const res = await fetch(req);
        if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
        return res;
      } catch {
        return new Response('', { status: 504 });
      }
    })());
  }
});
