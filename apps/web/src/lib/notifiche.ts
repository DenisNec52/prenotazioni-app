import { api } from '../api/client.ts'

/** L'app è aperta dalla schermata Home (installata) e non nel browser? */
export const installata = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true

// iPhone o iPad. Gli iPad recenti si presentano come «Mac»: li riconosce lo schermo touch.
export const iPhone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

/** Il browser sa ricevere notifiche push? Su iPhone solo con l'app installata (iOS 16.4+). */
export const pushPossibile = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

// Registra il service worker necessario per le notifiche push.
async function registrazione() {
  return navigator.serviceWorker.register('/sw.js', { scope: '/' }).then(() => navigator.serviceWorker.ready)
}

/** Iscrizione di questo dispositivo, se c'è. */
export async function iscrizioneAttuale(): Promise<PushSubscription | null> {
  if (!pushPossibile() || Notification.permission !== 'granted') return null
  const reg = await navigator.serviceWorker.getRegistration('/')
  return (await reg?.pushManager.getSubscription()) ?? null
}

// Converte una chiave in formato base64url in un array di byte.
function chiaveInByte(b64url: string) {
  const b64 = (b64url + '='.repeat((4 - (b64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
}

/** Chiede il permesso (va chiamata da un tocco), iscrive il dispositivo e lo comunica al server. */
export async function attivaNotifiche(): Promise<'ok' | 'negato'> {
  if ((await Notification.requestPermission()) !== 'granted') return 'negato'
  const reg = await registrazione()
  const { chiave } = await api.admin.chiaveNotifiche()
  let sub = await reg.pushManager.getSubscription()
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chiaveInByte(chiave) })
  const j = sub.toJSON()
  await api.admin.iscriviNotifiche({ endpoint: j.endpoint!, keys: { p256dh: j.keys!.p256dh!, auth: j.keys!.auth! } })
  return 'ok'
}

// Disattiva le notifiche cancellando l'iscrizione dal server e dal browser.
export async function disattivaNotifiche() {
  const sub = await iscrizioneAttuale()
  if (!sub) return
  await api.admin.togliNotifiche(sub.endpoint)
  await sub.unsubscribe()
}
