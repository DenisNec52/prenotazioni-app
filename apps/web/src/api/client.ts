import type {
  Agenda,
  AttivitaPubblica,
  Backup,
  Chiusura,
  ChiusuraInput,
  ClienteAdmin,
  CorpoRegistrazione,
  Disponibilita,
  FotoLavoro,
  FiltriPrenotazioni,
  GiorniMese,
  Impostazioni,
  Modello,
  Sito,
  NuovaPrenotazione,
  NuovaPrenotazioneAdmin,
  OperatoreAdmin,
  OperatoreInput,
  Pagina,
  ParametriPagina,
  Prenotazione,
  Riepilogo,
  ServizioAdmin,
  ServizioInput,
  ServizioPubblico,
  StatoPrenotazione,
  Utente,
} from './tipi.ts'

const BASE = '/api'

/** Errore restituito dal server (messaggio in italiano) o dalla rete (status 0). */
export class ErroreApi extends Error {
  status: number
  campi?: Record<string, string>
  constructor(messaggio: string, status: number, campi?: Record<string, string>) {
    super(messaggio)
    this.name = 'ErroreApi'
    this.status = status
    this.campi = campi
  }
}

type Query = Record<string, string | number | boolean | null | undefined>

interface Opzioni {
  metodo?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  corpo?: unknown
  query?: Query
  intestazioni?: Record<string, string>
  /** Corpo binario (es. una foto): mandato così com'è, col suo tipo. */
  file?: Blob
}

// La sessione scaduta (401 fuori da /auth) viene segnalata all'interfaccia da questo gestore.
let gestore401: (() => void) | null = null
export function impostaGestore401(fn: (() => void) | null) {
  gestore401 = fn
}

export function stringaQuery(query?: Query): string {
  if (!query) return ''
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null || v === '') continue
    p.set(k, String(v))
  }
  const s = p.toString()
  return s ? `?${s}` : ''
}

async function richiesta<T>(percorso: string, opz: Opzioni = {}): Promise<T> {
  const { metodo = 'GET', corpo, query, intestazioni, file } = opz
  const headers: Record<string, string> = { Accept: 'application/json', ...intestazioni }
  if (corpo !== undefined) headers['Content-Type'] = 'application/json'
  if (file) headers['Content-Type'] = file.type

  let risposta: Response
  try {
    risposta = await fetch(BASE + percorso + stringaQuery(query), {
      method: metodo,
      credentials: 'include',
      headers,
      body: file ?? (corpo !== undefined ? JSON.stringify(corpo) : undefined),
    })
  } catch {
    throw new ErroreApi('Impossibile contattare il server. Controlla la connessione e riprova.', 0)
  }

  if (risposta.status === 204) return undefined as T

  let dati: unknown = null
  try {
    const testo = await risposta.text()
    dati = testo ? JSON.parse(testo) : null
  } catch {
    dati = null
  }

  if (!risposta.ok) {
    if (risposta.status === 401 && !percorso.startsWith('/auth/')) gestore401?.()
    const d = dati as { errore?: unknown; campi?: unknown } | null
    const messaggio =
      typeof d?.errore === 'string' && d.errore ? d.errore : `Errore imprevisto (${risposta.status}). Riprova più tardi.`
    const campi = d?.campi && typeof d.campi === 'object' ? (d.campi as Record<string, string>) : undefined
    throw new ErroreApi(messaggio, risposta.status, campi)
  }
  return dati as T
}

/** Alcune liste admin possono arrivare come array semplice o come pagina: accettiamo entrambe. */
export function comeElenco<T>(r: T[] | Pagina<T>): T[] {
  return Array.isArray(r) ? r : r.elementi
}

const pag = (p?: ParametriPagina): Query => ({ pagina: p?.pagina, perPagina: p?.perPagina })

export const api = {
  // Accesso
  io: () => richiesta<Utente>('/auth/io'),
  accedi: (email: string, password: string) =>
    richiesta<Utente>('/auth/accedi', { metodo: 'POST', corpo: { email, password } }),
  registrati: (corpo: CorpoRegistrazione) => richiesta<Utente>('/auth/registrati', { metodo: 'POST', corpo }),
  esci: () => richiesta<void>('/auth/esci', { metodo: 'POST' }),

  // Pubblico
  attivita: () => richiesta<AttivitaPubblica>('/pubblico/attivita'),
  servizi: () => richiesta<ServizioPubblico[]>('/pubblico/servizi'),
  lavori: () => richiesta<FotoLavoro[]>('/pubblico/lavori'),
  disponibilita: (servizio: string, data: string, operatore?: string | null, extra: string[] = []) =>
    richiesta<Disponibilita>('/pubblico/disponibilita', { query: { servizio, data, operatore, extra: extra.join(',') } }),
  giorni: (servizio: string, mese: string, operatore?: string | null, extra: string[] = []) =>
    richiesta<GiorniMese>('/pubblico/giorni', { query: { servizio, mese, operatore, extra: extra.join(',') } }),

  // Cliente
  miePrenotazioni: (quando: 'future' | 'passate', p?: ParametriPagina) =>
    richiesta<Pagina<Prenotazione>>('/mie/prenotazioni', { query: { quando, ...pag(p) } }),
  creaPrenotazione: (corpo: NuovaPrenotazione) =>
    richiesta<Prenotazione>('/mie/prenotazioni', { metodo: 'POST', corpo }),
  annullaPrenotazione: (id: string) =>
    richiesta<Prenotazione>(`/mie/prenotazioni/${encodeURIComponent(id)}/annulla`, { metodo: 'POST' }),
  esportaMiei: () => richiesta<unknown>('/mie/esporta'),
  cambiaPassword: (attuale: string, nuova: string) =>
    richiesta<void>('/mie/password', { metodo: 'POST', corpo: { attuale, nuova } }),
  esciOvunque: () => richiesta<void>('/mie/esci-ovunque', { metodo: 'POST' }),
  eliminaAccount: (password: string) => richiesta<void>('/mie/account', { metodo: 'DELETE', corpo: { password } }),

  // Titolare
  admin: {
    riepilogo: () => richiesta<Riepilogo>('/admin/riepilogo'),
    agenda: (da: string, a: string, operatore?: string, annullate = false) =>
      richiesta<Agenda>('/admin/agenda', { query: { da, a, operatore, annullate: annullate ? 1 : undefined } }),
    prenotazioni: (f: FiltriPrenotazioni) =>
      richiesta<Pagina<Prenotazione>>('/admin/prenotazioni', { query: { ...f } as Query }),
    creaPrenotazione: (corpo: NuovaPrenotazioneAdmin) =>
      richiesta<Prenotazione>('/admin/prenotazioni', { metodo: 'POST', corpo }),
    cambiaStato: (id: string, stato: StatoPrenotazione) =>
      richiesta<Prenotazione>(`/admin/prenotazioni/${encodeURIComponent(id)}`, { metodo: 'PATCH', corpo: { stato } }),

    servizi: () => richiesta<ServizioAdmin[] | Pagina<ServizioAdmin>>('/admin/servizi', { query: { perPagina: 100 } }),
    creaServizio: (corpo: ServizioInput) => richiesta<ServizioAdmin>('/admin/servizi', { metodo: 'POST', corpo }),
    aggiornaServizio: (id: string, corpo: ServizioInput) =>
      richiesta<ServizioAdmin>(`/admin/servizi/${encodeURIComponent(id)}`, { metodo: 'PUT', corpo }),
    eliminaServizio: (id: string) =>
      richiesta<void>(`/admin/servizi/${encodeURIComponent(id)}`, { metodo: 'DELETE' }),

    operatori: () =>
      richiesta<OperatoreAdmin[] | Pagina<OperatoreAdmin>>('/admin/operatori', { query: { perPagina: 100 } }),
    creaOperatore: (corpo: OperatoreInput) => richiesta<OperatoreAdmin>('/admin/operatori', { metodo: 'POST', corpo }),
    aggiornaOperatore: (id: string, corpo: OperatoreInput) =>
      richiesta<OperatoreAdmin>(`/admin/operatori/${encodeURIComponent(id)}`, { metodo: 'PUT', corpo }),
    eliminaOperatore: (id: string) =>
      richiesta<void>(`/admin/operatori/${encodeURIComponent(id)}`, { metodo: 'DELETE' }),

    chiusure: (da?: string, a?: string) =>
      richiesta<Chiusura[] | Pagina<Chiusura>>('/admin/chiusure', { query: { da, a, perPagina: 100 } }),
    creaChiusura: (corpo: ChiusuraInput, forza = false) =>
      richiesta<Chiusura>('/admin/chiusure', { metodo: 'POST', corpo, query: { forza: forza ? 1 : undefined } }),
    eliminaChiusura: (id: string) => richiesta<void>(`/admin/chiusure/${encodeURIComponent(id)}`, { metodo: 'DELETE' }),
    chiaveNotifiche: () => richiesta<{ chiave: string }>('/admin/notifiche/chiave'),
    iscriviNotifiche: (s: { endpoint: string; keys: { p256dh: string; auth: string } }) =>
      richiesta<void>('/admin/notifiche/iscrizione', { metodo: 'POST', corpo: s }),
    togliNotifiche: (endpoint: string) => richiesta<void>('/admin/notifiche/iscrizione', { metodo: 'DELETE', corpo: { endpoint } }),
    provaNotifiche: () => richiesta<{ inviate: number }>('/admin/notifiche/prova', { metodo: 'POST' }),

    impostazioni: () => richiesta<Impostazioni>('/admin/impostazioni'),
    salvaImpostazioni: (corpo: Impostazioni) =>
      richiesta<Impostazioni>('/admin/impostazioni', { metodo: 'PUT', corpo }),
    salvaSito: (corpo: Sito) => richiesta<Sito>('/admin/sito', { metodo: 'PUT', corpo }),

    lavori: () => richiesta<FotoLavoro[]>('/admin/lavori'),
    caricaFoto: (file: Blob, alt: string) =>
      richiesta<FotoLavoro>('/admin/lavori', { metodo: 'POST', file, query: { alt } }),
    descriviFoto: (id: string, alt: string) =>
      richiesta<FotoLavoro>(`/admin/lavori/${encodeURIComponent(id)}`, { metodo: 'PATCH', corpo: { alt } }),
    ordinaFoto: (ids: string[]) => richiesta<FotoLavoro[]>('/admin/lavori/ordine', { metodo: 'PUT', corpo: { ids } }),
    togliFoto: (id: string) => richiesta<void>(`/admin/lavori/${encodeURIComponent(id)}`, { metodo: 'DELETE' }),

    clienti: (q: string, p?: ParametriPagina) =>
      richiesta<Pagina<ClienteAdmin>>('/admin/clienti', { query: { q, ...pag(p) } }),

    esporta: () => richiesta<Backup>('/admin/esporta'),
    applicaModello: (tipo: Modello) =>
      richiesta<{ ok: true }>('/admin/modello', {
        metodo: 'POST',
        corpo: { tipo },
        intestazioni: { 'X-Conferma': 'SOSTITUISCI' },
      }),
    ripristina: (backup: unknown) =>
      richiesta<unknown>('/admin/ripristina', {
        metodo: 'POST',
        corpo: backup,
        intestazioni: { 'X-Conferma': 'RIPRISTINA' },
      }),
  },
}
