/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute, type PrecacheEntry } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { NetworkOnly } from 'workbox-strategies';

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: (string | PrecacheEntry)[];
};

interface PushPayload {
  id?: string;
  title?: string;
  body?: string;
  url?: string;
  tag?: string;
  badge?: number;
}

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

registerRoute(
  new NavigationRoute(createHandlerBoundToURL('index.html'), {
    denylist: [/^\/api\//, /^\/docs(?:\/|$)/]
  })
);
registerRoute(({ url }) => url.pathname.startsWith('/api/'), new NetworkOnly());

self.addEventListener('message', (event) => {
  const data = event.data as { type?: string } | undefined;
  if (data?.type === 'SKIP_WAITING') void self.skipWaiting();
});

self.addEventListener('push', (event) => {
  event.waitUntil(
    (async () => {
      let payload: PushPayload = {
        title: 'Hubblarr',
        body: 'You have a new update from your media stack.',
        url: '/'
      };
      try {
        payload = { ...payload, ...(event.data?.json() as PushPayload) };
      } catch {
        if (event.data?.text()) payload.body = event.data.text();
      }
      const registration = self.registration as ServiceWorkerRegistration & {
        setAppBadge?: (count?: number) => Promise<void>;
      };
      if (payload.badge && registration.setAppBadge) {
        await registration.setAppBadge(payload.badge).catch(() => undefined);
      }
      await self.registration.showNotification(payload.title ?? 'Hubblarr', {
        body: payload.body,
        icon: '/icons/icon-192.png',
        badge: '/icons/icon-192.png',
        tag: payload.tag,
        data: {
          url: payload.url ?? '/',
          ...(payload.id ? { id: payload.id } : {})
        }
      });
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data as { url?: string; id?: string } | undefined;
  const target = new URL(data?.url ?? '/', self.location.origin).href;
  event.waitUntil(
    (async () => {
      const markRead = data?.id
        ? fetch(`/api/notifications/${encodeURIComponent(data.id)}/read`, {
            method: 'POST',
            credentials: 'same-origin'
          }).catch(() => undefined)
        : Promise.resolve();
      const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const opened = await (async () => {
        for (const client of clientList) {
          if ('navigate' in client) {
            try {
              await client.navigate(target);
            } catch {
              // Uncontrolled windows cannot be navigated; focus them instead.
            }
          }
          if ('focus' in client) return client.focus();
        }
        return self.clients.openWindow(target);
      })();
      await markRead;
      return opened;
    })()
  );
});
