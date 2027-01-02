// Custom Web Push (VAPID) Service Worker handlers imported into vite-plugin-pwa sw.js

self.addEventListener('push', (event) => {
  if (!event.data) return

  let payload = {}
  try {
    payload = event.data.json()
  } catch {
    payload = {
      title: 'My Life Manager',
      body: event.data.text(),
    }
  }

  const title = payload.title || 'My Life Manager'
  const options = {
    body: payload.body || 'Anda memiliki pengingat baru.',
    icon: payload.icon || '/pwa-192x192.png',
    badge: payload.badge || '/badge-96x96.png',
    tag: payload.tag || 'life-manager-reminder',
    renotify: true,
    data: {
      url: payload.url || '/',
    },
  }

  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const targetUrl = event.notification?.data?.url || '/'

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ('focus' in client) {
            if (targetUrl && 'navigate' in client) {
              client.navigate(targetUrl).catch(() => {})
            }
            return client.focus()
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl)
        }
        return undefined
      }),
  )
})
