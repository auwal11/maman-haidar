self.addEventListener('push', (event) => {
  let payload = {}
  try { payload = event.data ? event.data.json() : {} } catch { payload = { body: event.data?.text() ?? '' } }
  const title = payload.title || 'MAMAN HAIDAR'
  const body = payload.body || 'A new order needs your attention.'
  const url = typeof payload.url === 'string' && payload.url.startsWith('/admin') ? payload.url : '/admin'
  event.waitUntil(self.registration.showNotification(title, {
    body,
    icon: '/icons/mh-192.png',
    badge: '/icons/mh-192.png',
    vibrate: [180, 90, 180],
    requireInteraction: true,
    data: { url },
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const requested = event.notification.data?.url
  const target = new URL(typeof requested === 'string' && requested.startsWith('/admin') ? requested : '/admin', self.location.origin).href
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
    const adminClient = clients.find((client) => new URL(client.url).origin === self.location.origin && new URL(client.url).pathname.startsWith('/admin'))
    if (adminClient) return adminClient.navigate(target).then(() => adminClient.focus())
    return self.clients.openWindow(target)
  }))
})
