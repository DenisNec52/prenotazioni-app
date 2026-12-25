import type { Orari } from '../api/tipi.ts'

export const GIORNI = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica']

export const orariVuoti = (): Orari => GIORNI.map(() => ({ fasce: [] }))

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/

/** Controlla fasce valide, ordinate e non sovrapposte. Restituisce il messaggio d'errore o null. */
export function validaOrari(orari: Orari): string | null {
  for (let i = 0; i < orari.length; i++) {
    let fine = ''
    for (const f of orari[i].fasce) {
      if (!HHMM.test(f.da) || !HHMM.test(f.a)) return `${GIORNI[i]}: inserisci tutte le ore (formato 09:00).`
      if (f.da >= f.a) return `${GIORNI[i]}: l'ora di fine deve essere dopo quella di inizio.`
      if (fine && f.da < fine) return `${GIORNI[i]}: le fasce devono essere in ordine e non sovrapposte.`
      fine = f.a
    }
  }
  return null
}

export function descriviFasce(fasce: { da: string; a: string }[]): string {
  return fasce.length ? fasce.map((f) => `${f.da}–${f.a}`).join(', ') : 'Chiuso'
}

/** Ordina le fasce di ogni giorno per ora di inizio (comodità prima del salvataggio). */
export function ordinaOrari(orari: Orari): Orari {
  return orari.map((g) => ({ fasce: [...g.fasce].sort((a, b) => a.da.localeCompare(b.da)) }))
}

// Converte un orario in formato HH:MM in minuti totali per facilitare confronti e calcoli.
const inMinuti = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))

/**
 * Frase per «adesso» in home: aperto fino a…, apre alle…, oppure il prossimo giorno di apertura.
 * `giorno`: 0 = lunedì; `minuti`: dalla mezzanotte, ora dell'attività.
 */
export function statoApertura(orari: Orari, giorno: number, minuti: number): { aperto: boolean; testo: string } {
  for (const f of orari[giorno]?.fasce ?? []) {
    if (minuti >= inMinuti(f.da) && minuti < inMinuti(f.a)) return { aperto: true, testo: `Aperto ora, fino alle ${f.a}` }
    if (minuti < inMinuti(f.da)) return { aperto: false, testo: `Chiuso ora, apriamo alle ${f.da}` }
  }
  for (let n = 1; n <= 7; n++) {
    const g = (giorno + n) % 7
    const prima = orari[g]?.fasce[0]
    if (prima) {
      const quando = n === 1 ? 'domani' : GIORNI[g].toLowerCase()
      return { aperto: false, testo: `Chiuso ora, riapriamo ${quando} alle ${prima.da}` }
    }
  }
  return { aperto: false, testo: 'Al momento non ci sono orari di apertura' }
}

/** «Dal martedì al sabato» se i giorni aperti sono di fila, altrimenti «Lunedì, mercoledì e venerdì». */
export function giorniDiApertura(orari: Orari): string {
  const aperti = orari.map((g, i) => (g.fasce.length ? i : -1)).filter((i) => i >= 0)
  if (aperti.length === 0) return ''
  if (aperti.length === 7) return 'Aperti tutti i giorni'
  const nomi = aperti.map((i) => GIORNI[i].toLowerCase())
  const difila = aperti.every((g, k) => k === 0 || g === aperti[k - 1] + 1)
  if (difila && aperti.length > 2) return `Dal ${nomi[0]} al ${nomi.at(-1)}`
  const elenco = nomi.length === 1 ? nomi[0] : `${nomi.slice(0, -1).join(', ')} e ${nomi.at(-1)}`
  return elenco[0].toUpperCase() + elenco.slice(1)
}
