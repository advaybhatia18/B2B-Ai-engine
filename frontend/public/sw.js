/* Service Worker for B2B AI Engine PWA */

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

const PLATFORM_BADGES = {
  linkedin: 'in',
  instagram: 'IG',
  x: 'X',
  email: '@',
};

self.addEventListener('push', (event) => {
  let payload = {
    title: 'B2B AI Engine Alert',
    body: 'New prospect activity detected.',
    platform: 'linkedin',
    prospectId: null,
  };

  if (event.data) {
    try {
      payload = { ...payload, ...event.data.json() };
    } catch {
      payload.body = event.data.text();
    }
  }

  const badgeText = PLATFORM_BADGES[String(payload.platform || '').toLowerCase()] || 'AI';
  const scopeUrl = self.registration.scope || '/b2b-ai-engine/';
  const targetUrl = payload.prospectId
    ? `${scopeUrl}?tab=inbox&prospectId=${encodeURIComponent(payload.prospectId)}`
    : `${scopeUrl}?tab=inbox`;

  const options = {
    body: `[${badgeText}] ${payload.body || ''}`,
    icon: `${scopeUrl}icon-192.png`,
    badge: `${scopeUrl}icon-192.png`,
    tag: payload.tag || (payload.prospectId ? `prospect-${payload.prospectId}` : 'b2b-ai-alert'),
    renotify: true,
    vibrate: [150, 75, 150],
    data: {
      url: targetUrl,
      prospectId: payload.prospectId || null,
      platform: payload.platform || null,
    },
  };

  event.waitUntil(self.registration.showNotification(payload.title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const data = event.notification.data || {};
  const scopeUrl = self.registration.scope || '/b2b-ai-engine/';
  const targetUrl = data.url || `${scopeUrl}?tab=inbox`;

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url.startsWith(scopeUrl) && 'focus' in client) {
            client.postMessage({
              type: 'OPEN_PROSPECT_THREAD',
              prospectId: data.prospectId || null,
            });
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});
