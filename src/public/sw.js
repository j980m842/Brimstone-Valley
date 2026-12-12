// Brimstone Valley service worker: shows turn alerts for async duels.
// It does not cache anything; the game always loads fresh.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { body: event.data ? event.data.text() : '' };
  }
  event.waitUntil(self.registration.showNotification(data.title || 'Brimstone Valley', {
    body: data.body || 'Your duel has an update.',
    tag: data.tag || 'bv',
    renotify: true,
    icon: './icon-192.png',
    badge: './icon-192.png',
    data: { url: data.url || self.registration.scope }
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || self.registration.scope;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (client.url.startsWith(self.registration.scope)) {
        client.postMessage({ type: 'bv-open', url });
        return client.focus();
      }
    }
    return self.clients.openWindow(url);
  })());
});
