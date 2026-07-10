// Service worker de Training Day — PWA instalable + offline básico + Web Push.
const CACHE = 'td-cache-v1';
const APP_SHELL = ['/', '/offline'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // No interceptar datos dinámicos.
  if (url.pathname.startsWith('/api') || url.pathname.startsWith('/_next/data')) return;
  // Nunca tocar los chunks de HMR/Turbopack: cache-first los rompe en desarrollo
  // (ChunkLoadError). Sus nombres contienen `turbopack`, `hmr` o `webpack`.
  if (/turbopack|hmr|webpack|__nextjs/.test(url.pathname)) return;

  // Navegación: network-first con fallback offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() => caches.match('/offline').then((r) => r || caches.match('/')))
    );
    return;
  }

  // Estáticos: cache-first, poblando caché en segundo plano.
  const isStatic =
    url.pathname.startsWith('/_next/static') ||
    /\.(png|jpg|jpeg|webp|avif|svg|ico|woff2?|css|js)$/.test(url.pathname);
  if (!isStatic) return;

  event.respondWith(
    caches.match(req).then(
      (cached) =>
        cached ||
        fetch(req).then((res) => {
          if (res.ok) {
            const clone = res.clone();
            caches.open(CACHE).then((c) => c.put(req, clone));
          }
          return res;
        })
    )
  );
});

// ── Web Push (preparado; requiere claves VAPID y un job de envío) ───────────
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = data.title || 'Training Day';
  const options = {
    body: data.body || '¡No rompas tu racha! Entrena hoy. 🔥',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    data: { url: data.url || '/dashboard' },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || '/dashboard';
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then((wins) => {
      for (const w of wins) {
        if (w.url.includes(target) && 'focus' in w) return w.focus();
      }
      return self.clients.openWindow(target);
    })
  );
});
