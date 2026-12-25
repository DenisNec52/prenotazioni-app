import { describe, expect, it } from 'vitest'
import { eventoIcs } from './file.ts'

describe('eventoIcs', () => {
  it('orari in UTC e testo protetto', () => {
    const ics = eventoIcs({ id: 'abc', inizio: '2026-12-09T08:00:00.000Z', fine: '2026-12-09T09:00:00.000Z', titolo: 'Taglio; donna', luogo: 'Via Roma 12, Roma' })
    expect(ics).toContain('DTSTART:20261209T080000Z')
    expect(ics).toContain('DTEND:20261209T090000Z')
    expect(ics).toContain('SUMMARY:Taglio\\; donna')
    expect(ics).toContain('LOCATION:Via Roma 12\\, Roma')
    expect(ics.split('\r\n')[0]).toBe('BEGIN:VCALENDAR')
  })
})
