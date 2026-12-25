/** Fa scaricare al browser un oggetto come file JSON. */
export function scaricaJson(nomeFile: string, dati: unknown) {
  scaricaTesto(nomeFile, JSON.stringify(dati, null, 2), 'application/json')
}

/** Fa scaricare al browser un testo come file. */
export function scaricaTesto(nomeFile: string, testo: string, tipo: string) {
  const blob = new Blob([testo], { type: tipo })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nomeFile
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Percorso di ritorno sicuro: solo percorsi interni (evita redirect verso altri siti). */
export function ritornoSicuro(da: string | null, predefinito = '/'): string {
  return da && da.startsWith('/') && !da.startsWith('//') && !da.includes('\\') ? da : predefinito
}

// Istante in UTC nel formato compatto di iCalendar, es. 20261209T080000Z (senza trattini, due punti e millesimi).
const istanteIcs = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
/** Nei file .ics virgola, punto e virgola e a capo vanno protetti. */
const testoIcs = (t: string) =>
  t.replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\r?\n/g, '\\n')

/** Evento da aprire con il calendario del telefono o del computer (formato iCalendar). */
export function eventoIcs(e: { id: string; inizio: string; fine: string; titolo: string; luogo: string }): string {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//prenotazioni//IT',
    'BEGIN:VEVENT',
    `UID:${e.id}@prenotazioni`,
    `DTSTAMP:${istanteIcs(new Date().toISOString())}`,
    `DTSTART:${istanteIcs(e.inizio)}`,
    `DTEND:${istanteIcs(e.fine)}`,
    `SUMMARY:${testoIcs(e.titolo)}`,
    `LOCATION:${testoIcs(e.luogo)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')
}
