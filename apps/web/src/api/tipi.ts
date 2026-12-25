// Tipi del contratto API (vedi SPEC.md, sezione «API»). Date = stringhe ISO UTC; importi = centesimi interi.

export type Ruolo = 'cliente' | 'titolare'

export interface Utente {
  id: string
  email: string
  nome: string
  telefono?: string | null
  ruolo: Ruolo
}

export interface Pagina<T> {
  elementi: T[]
  totale: number
  pagina: number
  perPagina: number
}

export interface ParametriPagina {
  pagina?: number
  perPagina?: number
}

export interface Fascia {
  da: string // HH:mm
  a: string // HH:mm
}
export interface GiornoOrari {
  fasce: Fascia[]
}
/** 7 elementi: indice 0 = lunedì ... 6 = domenica. Fasce vuote = chiuso. */
export type Orari = GiornoOrari[]

export interface AttivitaPubblica {
  nome: string
  descrizione: string
  indirizzo: string
  telefono: string
  orari: Orari
  passoMinuti: number
  annullabileFinoMinuti: number
  prenotabileFinoGiorni: number
  sito: Sito
}

/** Palette del sito pubblico (vedi `[data-tema]` in index.css). */
export const TEMI = ['terra', 'salvia', 'notte', 'cipria', 'barbiere'] as const
export type Tema = (typeof TEMI)[number]

/** Siti già compilati che il titolare può caricare da Gestione → Sito. */
export type Modello = 'salone' | 'barbiere'

/** Testi e aspetto del sito, modificabili dal titolare in Gestione → Sito. */
export interface Sito {
  slogan: string
  chiSiamo: string
  avviso: string
  tema: Tema
  /** '' oppure https://instagram.com/… */
  instagram: string
  piePagina: string
  /** Sito di prova da mostrare a un cliente: avviso fisso e niente indicizzazione su Google. */
  demo: boolean
}

export interface OperatoreBreve {
  id: string
  nome: string
  colore: string
}

export interface ServizioPubblico {
  id: string
  nome: string
  descrizione: string
  durataMinuti: number
  prezzoCent: number
  operatori: OperatoreBreve[]
}

export interface OrarioLibero {
  inizio: string
  operatori: string[]
}
export interface Disponibilita {
  data: string
  orari: OrarioLibero[]
}
export interface GiorniMese {
  giorni: { data: string; liberi: number }[]
}

export type StatoPrenotazione = 'confermata' | 'annullata' | 'completata' | 'assente'

export interface Prenotazione {
  id: string
  inizio: string
  fine: string
  stato: StatoPrenotazione
  note: string
  servizio: { id: string; nome: string }
  operatore: OperatoreBreve
  prezzoCent: number
  durataMinuti: number
  annullabile: boolean
  cliente?: { id: string; nome: string; email: string; telefono?: string | null } | null
  ospite?: { nome: string; telefono: string } | null
}

export interface NuovaPrenotazione {
  servizio: string
  /** Servizi aggiunti al principale nello stesso appuntamento. */
  extra?: string[]
  operatore?: string
  inizio: string
  note?: string
}
export interface NuovaPrenotazioneAdmin {
  servizio: string
  /** Servizi aggiunti al principale nello stesso appuntamento. */
  extra?: string[]
  operatore: string
  inizio: string
  note?: string
  cliente?: string
  ospite?: { nome: string; telefono: string }
}

export interface Riepilogo {
  oggi: number
  settimana: number
  incassoSettimanaCent: number
  prossime: Prenotazione[]
}

export interface Chiusura {
  id: string
  da: string
  a: string
  /** id dell'operatore, oggetto con id, oppure null (= tutta l'attività). */
  operatore: string | { id: string; nome?: string } | null
  motivo: string
}
export interface ChiusuraInput {
  da: string
  a: string
  operatore: string | null
  motivo: string
}
export interface Agenda {
  prenotazioni: Prenotazione[]
  chiusure: Chiusura[]
}

export interface FiltriPrenotazioni extends ParametriPagina {
  stato?: StatoPrenotazione | ''
  operatore?: string
  da?: string
  a?: string
  q?: string
}

export interface Impostazioni {
  nome: string
  descrizione: string
  indirizzo: string
  telefono: string
  fusoOrario: string
  passoMinuti: number
  anticipoMinimoMinuti: number
  prenotabileFinoGiorni: number
  annullabileFinoMinuti: number
  orari: Orari
  sito: Sito
}

export interface OperatoreAdmin {
  id: string
  nome: string
  colore: string
  orari: Orari | null
  attivo: boolean
}
export type OperatoreInput = Omit<OperatoreAdmin, 'id'>

export interface ServizioAdmin {
  id: string
  nome: string
  descrizione: string
  durataMinuti: number
  prezzoCent: number
  /** id oppure oggetti con id, a seconda di come risponde l'API. */
  operatori: (string | { id: string })[]
  attivo: boolean
  ordine: number
}
export interface ServizioInput {
  nome: string
  descrizione: string
  durataMinuti: number
  prezzoCent: number
  operatori: string[]
  attivo: boolean
  ordine: number
}

export interface ClienteAdmin {
  id: string
  nome: string
  email: string
  telefono?: string | null
  prenotazioni: number
  ultimaVisita: string | null
}

export interface Backup {
  versione: number
  creatoIl: string
  [chiave: string]: unknown
}

export interface CorpoRegistrazione {
  email: string
  password: string
  nome: string
  telefono?: string
}

/** Una foto della galleria dei lavori. `src` è già l'indirizzo da mettere nell'<img>. */
export interface FotoLavoro {
  id: string
  alt: string
  src: string
}
