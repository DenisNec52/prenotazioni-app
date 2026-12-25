import { describe, expect, it } from 'vitest'
import type { Orari } from '../api/tipi.ts'
import { giorniDiApertura, statoApertura } from './orari.ts'

const giornata = { fasce: [{ da: '09:00', a: '13:00' }, { da: '14:30', a: '19:00' }] }
const chiuso = { fasce: [] }
// lunedì chiuso, martedì–sabato aperto, domenica chiuso
const orari: Orari = [chiuso, giornata, giornata, giornata, giornata, giornata, chiuso]
const ore = (h: number, m = 0) => h * 60 + m

describe('statoApertura', () => {
  it('dentro una fascia: aperto fino alla fine della fascia', () => {
    expect(statoApertura(orari, 1, ore(10))).toEqual({ aperto: true, testo: 'Aperto ora, fino alle 13:00' })
  })
  it('in pausa pranzo: apre alla fascia dopo', () => {
    expect(statoApertura(orari, 1, ore(13, 30)).testo).toBe('Chiuso ora, apriamo alle 14:30')
  })
  it('alla chiusura in punto è già chiuso', () => {
    expect(statoApertura(orari, 1, ore(19)).testo).toBe('Chiuso ora, riapriamo domani alle 09:00')
  })
  it('sabato sera salta domenica e lunedì', () => {
    expect(statoApertura(orari, 5, ore(20)).testo).toBe('Chiuso ora, riapriamo martedì alle 09:00')
  })
  it('senza orari non va in loop', () => {
    expect(statoApertura(Array.from({ length: 7 }, () => chiuso), 0, 0).aperto).toBe(false)
  })
})

describe('giorniDiApertura', () => {
  const g = (aperti: number[]): Orari => Array.from({ length: 7 }, (_, i) => (aperti.includes(i) ? giornata : chiuso))
  it('giorni di fila', () => expect(giorniDiApertura(orari)).toBe('Dal martedì al sabato'))
  it('giorni sparsi', () => expect(giorniDiApertura(g([0, 2, 4]))).toBe('Lunedì, mercoledì e venerdì'))
  it('due giorni', () => expect(giorniDiApertura(g([5, 6]))).toBe('Sabato e domenica'))
  it('sempre aperti o mai', () => {
    expect(giorniDiApertura(g([0, 1, 2, 3, 4, 5, 6]))).toBe('Aperti tutti i giorni')
    expect(giorniDiApertura(g([]))).toBe('')
  })
})
