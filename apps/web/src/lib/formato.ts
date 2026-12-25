// Formati italiani. Tutte le ore sono mostrate nel fuso dell'attività (Europe/Rome).
export const FUSO = 'Europe/Rome'

const fData = new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short', timeZone: FUSO })
const fDataLunga = new Intl.DateTimeFormat('it-IT', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: FUSO,
})
const fOra = new Intl.DateTimeFormat('it-IT', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: FUSO,
})
const fNumero = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

type DataInput = string | Date

/** Una data «YYYY-MM-DD» (senza ora) diventa un istante a mezzogiorno UTC: stesso giorno in Italia. */
function comeData(d: DataInput): Date {
  if (d instanceof Date) return d
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T12:00:00Z`) : new Date(d)
}

/** «mar 9 dic» */
export const formatoData = (d: DataInput) => fData.format(comeData(d))
/** «martedì 9 dicembre 2025» */
export const formatoDataLunga = (d: DataInput) => fDataLunga.format(comeData(d))
/** «14:30» */
export const formatoOra = (d: DataInput) => fOra.format(comeData(d))
/** «mar 9 dic, 14:30» */
export const formatoDataOra = (d: DataInput) => `${formatoData(d)}, ${formatoOra(d)}`

/** «€ 25,00» (importo in centesimi) */
export function formatoPrezzo(cent: number): string {
  return `€ ${fNumero.format(cent / 100)}`
}

/** «45 min», «1 h», «1 h 30 min» */
export function formatoDurata(minuti: number): string {
  const h = Math.floor(minuti / 60)
  const m = minuti % 60
  if (h === 0) return `${m} min`
  return m === 0 ? `${h} h` : `${h} h ${m} min`
}

/** Da testo dell'utente («25», «25,5», «25.50») a centesimi; null se non valido. */
export function euroInCentesimi(testo: string): number | null {
  const t = testo.trim().replace(',', '.')
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(t)) return null
  return Math.round(Number(t) * 100)
}

/** Da centesimi a testo per un campo di input («25,50»). */
export function centesimiInEuro(cent: number): string {
  return (cent / 100).toFixed(2).replace('.', ',')
}

const NOMI_STATO = { confermata: 'Confermata', completata: 'Completata', annullata: 'Annullata', assente: 'Assente' } as const
export const nomeStato = (s: keyof typeof NOMI_STATO) => NOMI_STATO[s]
