import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, comeElenco, ErroreApi, impostaGestore401, stringaQuery } from './client.ts'

const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } })

let fetchFinto: ReturnType<typeof vi.fn>

beforeEach(() => {
  fetchFinto = vi.fn()
  vi.stubGlobal('fetch', fetchFinto)
})
afterEach(() => {
  vi.unstubAllGlobals()
  impostaGestore401(null)
})

describe('client API', () => {
  it('usa percorsi relativi a /api con i cookie', async () => {
    fetchFinto.mockResolvedValue(json({ nome: 'Salone' }))
    await api.attivita()
    const [url, init] = fetchFinto.mock.calls[0]
    expect(url).toBe('/api/pubblico/attivita')
    expect(init.credentials).toBe('include')
    expect(init.method).toBe('GET')
  })

  it('costruisce la query saltando i valori vuoti', async () => {
    expect(stringaQuery({ a: '1', b: undefined, c: '', d: null, e: 0 })).toBe('?a=1&e=0')
    expect(stringaQuery({})).toBe('')
    fetchFinto.mockResolvedValue(json({ data: '2026-01-05', orari: [] }))
    await api.disponibilita('s1', '2026-01-05', null)
    expect(fetchFinto.mock.calls[0][0]).toBe('/api/pubblico/disponibilita?servizio=s1&data=2026-01-05')
  })

  it('agenda: chiede le annullate solo quando servono', async () => {
    fetchFinto.mockImplementation(async () => json({ prenotazioni: [], chiusure: [] }))
    await api.admin.agenda('2026-01-05', '2026-01-05')
    await api.admin.agenda('2026-01-05', '2026-01-05', undefined, true)
    expect(fetchFinto.mock.calls.map((c) => c[0])).toEqual([
      '/api/admin/agenda?da=2026-01-05&a=2026-01-05',
      '/api/admin/agenda?da=2026-01-05&a=2026-01-05&annullate=1',
    ])
  })

  it('invia il corpo JSON nei POST', async () => {
    fetchFinto.mockResolvedValue(json({ id: '1' }, 201))
    await api.creaPrenotazione({ servizio: 's1', inizio: '2026-01-05T09:00:00.000Z' })
    const [, init] = fetchFinto.mock.calls[0]
    expect(init.method).toBe('POST')
    expect(init.headers['Content-Type']).toBe('application/json')
    expect(JSON.parse(init.body)).toEqual({ servizio: 's1', inizio: '2026-01-05T09:00:00.000Z' })
  })

  it('trasforma gli errori in eccezioni col messaggio italiano del server', async () => {
    fetchFinto.mockResolvedValue(json({ errore: 'Orario appena preso da un altro cliente, scegline un altro' }, 409))
    const errore = await api.creaPrenotazione({ servizio: 's', inizio: 'x' }).catch((e) => e)
    expect(errore).toBeInstanceOf(ErroreApi)
    expect(errore.status).toBe(409)
    expect(errore.message).toBe('Orario appena preso da un altro cliente, scegline un altro')
  })

  it('porta con sé gli errori per campo', async () => {
    fetchFinto.mockResolvedValue(json({ errore: 'Dati non validi', campi: { email: 'Email non valida' } }, 400))
    const errore = await api.accedi('x', 'y').catch((e) => e)
    expect(errore.campi).toEqual({ email: 'Email non valida' })
  })

  it('gestisce 204 senza corpo', async () => {
    fetchFinto.mockResolvedValue(new Response(null, { status: 204 }))
    await expect(api.esci()).resolves.toBeUndefined()
  })

  it('messaggio generico se la risposta d\'errore non è JSON', async () => {
    fetchFinto.mockResolvedValue(new Response('<html>boom</html>', { status: 502 }))
    const errore = await api.attivita().catch((e) => e)
    expect(errore.status).toBe(502)
    expect(errore.message).toMatch(/Errore imprevisto/)
  })

  it('errore di rete → status 0', async () => {
    fetchFinto.mockRejectedValue(new TypeError('failed'))
    const errore = await api.attivita().catch((e) => e)
    expect(errore.status).toBe(0)
    expect(errore.message).toMatch(/Impossibile contattare/)
  })

  it('segnala la sessione scaduta solo fuori da /auth', async () => {
    const gestore = vi.fn()
    impostaGestore401(gestore)
    fetchFinto.mockResolvedValue(json({ errore: 'Accedi' }, 401))
    await api.miePrenotazioni('future').catch(() => {})
    expect(gestore).toHaveBeenCalledTimes(1)
    await api.io().catch(() => {})
    expect(gestore).toHaveBeenCalledTimes(1)
  })

  it('il ripristino manda l\'intestazione di conferma', async () => {
    fetchFinto.mockResolvedValue(json({ ok: true }))
    await api.admin.ripristina({ versione: 1 })
    expect(fetchFinto.mock.calls[0][1].headers['X-Conferma']).toBe('RIPRISTINA')
  })

  it('la chiusura forzata aggiunge ?forza=1', async () => {
    fetchFinto.mockResolvedValue(json({ id: 'c' }, 201))
    await api.admin.creaChiusura({ da: 'a', a: 'b', operatore: null, motivo: 'm' }, true)
    expect(fetchFinto.mock.calls[0][0]).toBe('/api/admin/chiusure?forza=1')
  })

  it('comeElenco accetta array o pagina', () => {
    expect(comeElenco([1, 2])).toEqual([1, 2])
    expect(comeElenco({ elementi: [3], totale: 1, pagina: 1, perPagina: 20 })).toEqual([3])
  })
})
