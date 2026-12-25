// Service worker: serve solo per le notifiche al titolare (nessuna cache delle pagine).
self.addEventListener('install', () => self.skipWaiting())
// Assicura che il service worker prenda il controllo immediatamente delle nuove finestre aperte.
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))

self.addEventListener('push', (e) => {
  let d = { titolo: 'Prenotazioni', testo: '', url: '/gestione' }
  try {
    d = { ...d, ...e.data.json() }
  } catch {
    /* avviso senza contenuto leggibile: si mostra quello predefinito */
  }
  e.waitUntil(
    self.registration.showNotification(d.titolo, {
      body: d.testo,
      icon: '/icona-192.png',
      badge: '/icona-192.png',
      data: { url: d.url },
      tag: d.url, // avvisi dello stesso giorno non si accumulano all'infinito
      renotify: true,
    }),
  )
})

// Tocco sulla notifica: apre (o riporta in primo piano) l'app sulla pagina giusta, solo su questo sito.
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const url = new URL(e.notification.data?.url || '/gestione', self.location.origin)
  if (url.origin !== self.location.origin) return
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (finestre) => {
      for (const f of finestre) {
        if ('focus' in f) {
          await f.focus()
          if ('navigate' in f) return f.navigate(url.href)
          return
        }
      }
      return self.clients.openWindow(url.href)
    }),
  )
})
