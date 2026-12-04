/* Push only. Authenticated pages always go to the network. */
function clubUrl(value) {
  const fallback = new URL('/dashboard', self.location.origin)
  try {
    const url = new URL(typeof value === 'string' ? value : fallback.href, fallback)
    return url.origin === fallback.origin && !url.username && !url.password ? url.href : fallback.href
  } catch {
    return fallback.href
  }
}

self.addEventListener('push', (event) => {
  let message = {}
  try {
    message = event.data?.json() || {}
  } catch {
    // Still show a visible notification when a provider delivers an empty payload.
  }
  event.waitUntil(self.registration.showNotification(message.title || 'Fescue Golf Club', {
    body: message.body || 'Open Fescue for your club update.',
    icon: '/app-icon-192.png',
    data: { url: clubUrl(message.url) },
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = clubUrl(event.notification.data?.url)
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const current = windows.find((client) => client.url === target)
    if (current) return current.focus()
    return self.clients.openWindow(target)
  })())
})
