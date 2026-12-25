import { describe, expect, it } from 'vitest'
import {
  aggiungiGiorni,
  aggiungiMesi,
  dataRoma,
  giornoSettimana,
  giorniDelMese,
  lunediDi,
  minutiDelGiorno,
  romaAIso,
} from './date.ts'
import {
  centesimiInEuro,
  euroInCentesimi,
  formatoData,
  formatoDataOra,
  formatoDurata,
  formatoOra,
  formatoPrezzo,
} from './formato.ts'
import { ritornoSicuro } from './file.ts'
import { orariVuoti, validaOrari } from './orari.ts'

describe('formati', () => {
  it('data breve italiana', () => {
    expect(formatoData('2025-12-09T10:00:00Z')).toBe('mar 9 dic')
  })
  it('data senza ora (YYYY-MM-DD)', () => {
    expect(formatoData('2025-12-09')).toBe('mar 9 dic')
  })
  it('ora nel fuso Europe/Rome (inverno e estate)', () => {
    expect(formatoOra('2025-12-09T13:30:00Z')).toBe('14:30')
    expect(formatoOra('2026-07-01T12:30:00Z')).toBe('14:30')
  })
  it('data e ora insieme', () => {
    expect(formatoDataOra('2025-12-09T13:30:00Z')).toBe('mar 9 dic, 14:30')
  })
  it('a cavallo di mezzanotte usa il giorno italiano', () => {
    expect(formatoData('2025-12-09T23:30:00Z')).toBe('mer 10 dic')
  })
  it('prezzi', () => {
    expect(formatoPrezzo(2500)).toBe('€ 25,00')
    expect(formatoPrezzo(0)).toBe('€ 0,00')
    expect(formatoPrezzo(1999)).toBe('€ 19,99')
  })
  it('durata', () => {
    expect(formatoDurata(45)).toBe('45 min')
    expect(formatoDurata(60)).toBe('1 h')
    expect(formatoDurata(90)).toBe('1 h 30 min')
  })
  it('importi in input', () => {
    expect(euroInCentesimi('25')).toBe(2500)
    expect(euroInCentesimi('25,5')).toBe(2550)
    expect(euroInCentesimi('19.99')).toBe(1999)
    expect(euroInCentesimi('abc')).toBeNull()
    expect(euroInCentesimi('-3')).toBeNull()
    expect(centesimiInEuro(2550)).toBe('25,50')
  })
})

describe('date nel fuso Europe/Rome', () => {
  it('giorno e minuti locali', () => {
    expect(dataRoma('2025-12-09T23:30:00Z')).toBe('2025-12-10')
    expect(minutiDelGiorno('2025-12-09T13:30:00Z')).toBe(14 * 60 + 30)
  })
  it('aritmetica sui giorni e sui mesi', () => {
    expect(aggiungiGiorni('2025-12-31', 1)).toBe('2026-01-01')
    expect(aggiungiMesi('2025-12', 1)).toBe('2026-01')
    expect(aggiungiMesi('2026-01', -1)).toBe('2025-12')
    expect(giorniDelMese('2026-02')).toBe(28)
  })
  it('lunedì come primo giorno', () => {
    expect(giornoSettimana('2025-12-08')).toBe(0)
    expect(giornoSettimana('2025-12-14')).toBe(6)
    expect(lunediDi('2025-12-14')).toBe('2025-12-08')
  })
  it('da ora locale a ISO, anche nei cambi d\'ora legale', () => {
    expect(romaAIso('2025-12-09', '14:30')).toBe('2025-12-09T13:30:00.000Z')
    expect(romaAIso('2026-07-01', '14:30')).toBe('2026-07-01T12:30:00.000Z')
    // 29/03/2026: alle 3:00 inizia l'ora legale; 25/10/2026 finisce.
    expect(romaAIso('2026-03-29', '10:00')).toBe('2026-03-29T08:00:00.000Z')
    expect(romaAIso('2026-03-28', '10:00')).toBe('2026-03-28T09:00:00.000Z')
    expect(romaAIso('2026-10-25', '10:00')).toBe('2026-10-25T09:00:00.000Z')
  })
})

describe('orari e ritorno sicuro', () => {
  it('valida le fasce', () => {
    const o = orariVuoti()
    expect(validaOrari(o)).toBeNull()
    o[1].fasce = [{ da: '09:00', a: '13:00' }, { da: '15:00', a: '19:00' }]
    expect(validaOrari(o)).toBeNull()
    o[1].fasce = [{ da: '09:00', a: '13:00' }, { da: '12:00', a: '19:00' }]
    expect(validaOrari(o)).toMatch(/Martedì/)
    o[1].fasce = [{ da: '13:00', a: '09:00' }]
    expect(validaOrari(o)).toMatch(/dopo/)
  })
  it('accetta solo percorsi interni', () => {
    expect(ritornoSicuro('/prenota')).toBe('/prenota')
    expect(ritornoSicuro('//evil.com')).toBe('/')
    expect(ritornoSicuro('https://evil.com')).toBe('/')
    expect(ritornoSicuro(null)).toBe('/')
  })
})
