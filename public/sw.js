// Service Worker for Persistent Live Class Push Notifications & Instant DP Caching
const CACHE_NAME = 'study-alpha-v16';
const ASSETS_TO_CACHE = [
  '/manifest.json',
  '/thunder-logo.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/aarambh-2-batch-hd.jpg',
  '/udaan-2027-hd.png',
  '/mps-poster.avif',
  '/exclusive-content-dp.avif',
  '/study-material-dp.avif',
  '/lecture-dp.avif',
  '/liquid-glass-videos-dp.avif',
  '/liquid-glass-photos-dp.avif',
  '/notes-dp.avif',
  '/dpp-dp.avif',
  '/test-dp.avif',
  '/module-dp.avif',
  '/acp-dp.avif'
];

// Install Event
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.all(
        ASSETS_TO_CACHE.map((url) =>
          cache.add(url).catch(() => {})
        )
      );
    })
  );
});

// Activate Event
self.addEventListener('activate', (event) => {
  event.waitUntil(
    Promise.all([
      self.clients.claim(),
      caches.keys().then((keys) => {
        return Promise.all(
          keys.map((key) => {
            if (key !== CACHE_NAME) {
              return caches.delete(key);
            }
          })
        );
      })
    ])
  );
});

// Fetch Event: Cache-First for static folder DP images and public video midframe thumbnails
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept ranged media requests (like MP4 streaming) or authenticated API calls
  if (req.headers.has('range') || req.headers.has('authorization')) return;

  const isStaticDpImage =
    /\.(avif|webp|jpe?g|png|svg)$/i.test(url.pathname) &&
    !url.pathname.startsWith('/api/');

  const isPublicMidframe =
    (url.pathname === '/api/drive/midframe' || url.pathname === '/api/video/midframe') &&
    !url.searchParams.has('ticket');

  if (!isStaticDpImage && !isPublicMidframe) return;

  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(req).then((cached) => {
        const networkFetch = fetch(req)
          .then((networkRes) => {
            if (networkRes && networkRes.ok && networkRes.status === 200) {
              cache.put(req, networkRes.clone()).catch(() => {});
            }
            return networkRes;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
    )
  );
});

// Push Event: Handle server push notifications
self.addEventListener('push', (event) => {
  let data = {
    title: '🔴 LIVE CLASS ALERT!',
    body: 'A new live class is starting now. Tap to join!',
    icon: '/thunder-logo.svg',
    badge: '/thunder-logo.svg',
    tag: 'live_class_' + Date.now(),
    data: { url: '/' }
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      data = { ...data, ...parsed };
    } catch {
      data.body = event.data.text() || data.body;
    }
  }

  const options = {
    body: data.body,
    icon: data.icon || '/thunder-logo.svg',
    badge: data.badge || '/thunder-logo.svg',
    tag: data.tag || 'live_class_' + Date.now(),
    requireInteraction: true,
    renotify: true,
    vibrate: [200, 100, 200, 100, 200],
    data: data.data || { url: data.meetUrl || '/' },
    actions: [
      { action: 'open', title: '📹 Join Lecture' },
      { action: 'dismiss', title: 'Dismiss' }
    ]
  };

  event.waitUntil(
    self.registration.showNotification(data.title, options)
  );
});

// Notification Click Event
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  if (event.action === 'dismiss') return;

  const targetUrl = event.notification.data?.meetUrl || event.notification.data?.url || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      // Focus existing tab if open
      for (const client of clientList) {
        if ('focus' in client && client.url) {
          client.focus();
          client.postMessage({
            type: 'LIVE_NOTIFICATION_CLICK',
            payload: event.notification.data
          });
          return;
        }
      }
      // Otherwise open a new window
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});

// Message Listener from Main Window for direct persistent notification invocation
self.addEventListener('message', (event) => {
  if (!event.data) return;

  if (event.data.type === 'SHOW_NOTIFICATION' && event.data.payload) {
    const { title, body, customImageUrl, meetUrl, id } = event.data.payload;
    const options = {
      body: body || 'Live class started! Tap to join.',
      icon: customImageUrl || '/thunder-logo.svg',
      badge: '/thunder-logo.svg',
      tag: id || 'live_class_' + Date.now(),
      requireInteraction: true,
      renotify: true,
      vibrate: [200, 100, 200],
      data: { meetUrl: meetUrl || '/', id },
      actions: [
        { action: 'open', title: '📹 Join Lecture' },
        { action: 'dismiss', title: 'Dismiss' }
      ]
    };

    self.registration.showNotification(title || '🔴 LIVE NOW', options);
  }
});
