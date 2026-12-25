// Calcoli su date nel fuso Europe/Rome. Le date «solo giorno» sono stringhe YYYY-MM-DD.
import { FUSO } from './formato.ts'

const fParti = new Intl.DateTimeFormat('en-GB', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: FUSO,
})

function parti(d: Date) {
  const o: Record<string, number> = {}
  for (const p of fParti.formatToParts(d)) if (p.type !== 'literal') o[p.type] = Number(p.value)
  return { y: o.year, m: o.month, d: o.day, h: o.hour, mi: o.minute }
}

const due = (n: number) => String(n).padStart(2, '0')

/** Giorno (YYYY-MM-DD) di un istante, nel fuso dell'attività. */
export function dataRoma(i: string | Date): string {
  const p = parti(typeof i === 'string' ? new Date(i) : i)
  return `${p.y}-${due(p.m)}-${due(p.d)}`
}

/** Minuti trascorsi dalla mezzanotte (ora locale dell'attività). */
export function minutiDelGiorno(i: string | Date): number {
  const p = parti(typeof i === 'string' ? new Date(i) : i)
  return p.h * 60 + p.mi
}

export const oggiRoma = () => dataRoma(new Date())

const comeUtc = (data: string) => {
  const [y, m, d] = data.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d, 12))
}
const daUtc = (d: Date) => `${d.getUTCFullYear()}-${due(d.getUTCMonth() + 1)}-${due(d.getUTCDate())}`

export function aggiungiGiorni(data: string, n: number): string {
  const d = comeUtc(data)
  d.setUTCDate(d.getUTCDate() + n)
  return daUtc(d)
}

/** 0 = lunedì ... 6 = domenica (stessa convenzione degli orari). */
export function giornoSettimana(data: string): number {
  return (comeUtc(data).getUTCDay() + 6) % 7
}

export const lunediDi = (data: string) => aggiungiGiorni(data, -giornoSettimana(data))

/** YYYY-MM */
export const meseDi = (data: string) => data.slice(0, 7)

export function aggiungiMesi(mese: string, n: number): string {
  const [y, m] = mese.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + n, 1))
  return `${d.getUTCFullYear()}-${due(d.getUTCMonth() + 1)}`
}

export function giorniDelMese(mese: string): number {
  const [y, m] = mese.split('-').map(Number)
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

/** Giorno e ora locali dell'attività → ISO UTC (gestisce l'ora legale). */
export function romaAIso(data: string, ora: string): string {
  const [y, m, d] = data.split('-').map(Number)
  const [h, mi] = ora.split(':').map(Number)
  const guess = Date.UTC(y, m - 1, d, h, mi)
  const scarto = (t: number) => {
    const p = parti(new Date(t))
    return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi) - t
  }
  let t = guess - scarto(guess)
  t = guess - scarto(t)
  return new Date(t).toISOString()
}
