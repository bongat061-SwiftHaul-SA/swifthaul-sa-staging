/* SwiftHaul Support Centre background notification service worker. */
self.addEventListener('push', event => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch { payload = { body: 'You have a new SwiftHaul update.' }; }
  const title = String(payload.title || 'SwiftHaul Support').slice(0, 100);
  const body = String(payload.body || 'You have a new reply from SwiftHaul Support. Sign in to view it.').slice(0, 180);
  const target = String(payload.url || '/support/#support-account-title');
  event.waitUntil(self.registration.showNotification(title, {
    body,
    tag: String(payload.tag || 'swifthaul-support-update').slice(0, 100),
    data: { url: target },
    renotify: false,
    timestamp: Date.now()
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const requested = String(event.notification.data?.url || '/support/#support-account-title');
  let target;
  try {
    target = new URL(requested, self.location.origin);
    if (target.origin !== self.location.origin) target = new URL('/support/#support-account-title', self.location.origin);
  } catch {
    target = new URL('/support/#support-account-title', self.location.origin);
  }
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin === self.location.origin) {
        await client.navigate(target.href);
        return client.focus();
      }
    }
    return self.clients.openWindow(target.href);
  })());
});
