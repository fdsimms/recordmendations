// Browser notifications (src/lib/push.web.ts registers this). The server sends
// { title, body, path } through the browser's push service (server/src/push.ts, WebPusher).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let m = {};
  try {
    m = event.data ? event.data.json() : {};
  } catch {
    // A payload that isn't JSON still gets shown, as plain text.
    m = { title: 'Recordmendations', body: event.data ? event.data.text() : '' };
  }
  // Safari and Chrome both require every push to show something.
  event.waitUntil(
    self.registration.showNotification(m.title || 'Recordmendations', {
      body: m.body || '',
      icon: '/icon-192.png',
      data: { path: typeof m.path === 'string' && m.path.startsWith('/') ? m.path : '/' },
    }),
  );
});

// Tapping one opens what it's about: in the window that's already open (the app routes there), or a new one.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const path = (event.notification.data && event.notification.data.path) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => 'focus' in w);
      if (!open) return self.clients.openWindow(path);
      open.postMessage({ type: 'open', path });
      return open.focus();
    }),
  );
});
