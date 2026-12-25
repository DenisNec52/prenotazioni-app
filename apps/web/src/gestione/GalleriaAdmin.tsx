import { useState, type ChangeEvent } from 'react'
import { api, ErroreApi } from '../api/client.ts'
import type { FotoLavoro } from '../api/tipi.ts'
import { Avviso, Caricamento, ErroreBox } from '../componenti/ui.tsx'
import { useCarica } from '../hooks/useCarica.ts'
import { rimpicciolisci } from '../lib/immagine.ts'

// Limite massimo di foto nella galleria: non si possono aggiungere più di 12.
const MAX_FOTO = 12

const messaggio = (x: unknown, ripiego: string) =>
  x instanceof ErroreApi ? x.message : x instanceof Error ? x.message : ripiego

/** Gestione → Sito → Foto dei lavori: aggiungi, descrivi, riordina e togli le foto della galleria. */
export function GalleriaAdmin() {
  const elenco = useCarica(() => api.admin.lavori(), [])
  const [lavoro, setLavoro] = useState<string | null>(null)
  const [esito, setEsito] = useState<{ tipo: 'ok' | 'errore'; testo: string } | null>(null)
  const foto = elenco.dati ?? []

  async function esegui(testo: string, fn: () => Promise<unknown>, fatto?: string) {
    setLavoro(testo)
    setEsito(null)
    try {
      await fn()
      if (fatto) setEsito({ tipo: 'ok', testo: fatto })
    } catch (x) {
      setEsito({ tipo: 'errore', testo: messaggio(x, 'Operazione non riuscita.') })
    } finally {
      setLavoro(null)
      elenco.ricarica()
    }
  }

  // Gestisce l'upload di nuove foto: permette di selezionare e caricare immagini.
  function aggiungi(e: ChangeEvent<HTMLInputElement>) {
    const file = [...(e.target.files ?? [])]
    e.target.value = '' // si può scegliere di nuovo lo stesso file
    if (!file.length) return
    const posto = MAX_FOTO - foto.length
    if (file.length > posto) {
      setEsito({ tipo: 'errore', testo: `Puoi aggiungere ancora ${posto} foto (al massimo ${MAX_FOTO}).` })
      return
    }
    void esegui(
      'Carico le foto…',
      async () => {
        for (const f of file) await api.admin.caricaFoto(await rimpicciolisci(f), '')
      },
      file.length === 1 ? 'Foto aggiunta. Scrivi sotto cosa mostra: aiuta chi non vede e Google.' : 'Foto aggiunte.',
    )
  }

  // Modifica l'ordine delle foto nella galleria spostandole avanti o indietro.
  function sposta(i: number, passo: -1 | 1) {
    const ids = foto.map((f) => f.id)
    const j = i + passo
    if (j < 0 || j >= ids.length) return
    ;[ids[i], ids[j]] = [ids[j]!, ids[i]!]
    void esegui('Sposto…', () => api.admin.ordinaFoto(ids))
  }

  // Rimuove una foto dalla galleria, con conferma dell'utente.
  function togli(f: FotoLavoro) {
    if (!window.confirm('Togliere questa foto dal sito?')) return
    void esegui('Tolgo la foto…', () => api.admin.togliFoto(f.id), 'Foto tolta dal sito.')
  }

  return (
    <section className="card space-y-4" aria-labelledby="titolo-foto">
      <div>
        <h2 id="titolo-foto" className="text-2xl">
          Foto dei lavori
        </h2>
        <p className="mt-1 text-sm text-tenue">
          Le foto della galleria nella pagina iniziale, nell'ordine in cui le vedi qui (al massimo {MAX_FOTO}). Le foto
          del telefono vanno bene: il sito le rimpicciolisce da solo.
        </p>
      </div>

      {elenco.caricamento && !elenco.dati && <Caricamento />}
      {elenco.errore && <ErroreBox messaggio={elenco.errore} riprova={elenco.ricarica} />}

      {elenco.dati && foto.length === 0 && (
        <Avviso>Non ci sono ancora foto: la galleria compare nella pagina iniziale dalla prima foto che aggiungi.</Avviso>
      )}

      {foto.length > 0 && (
        <ul className="grid gap-4 sm:grid-cols-2">
          {foto.map((f, i) => (
            <li key={f.id} className="flex gap-3 rounded-md border border-sabbia p-2">
              <img src={f.src} alt="" className="h-28 w-21 shrink-0 rounded object-cover" loading="lazy" />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <label className="text-sm">
                  <span className="etichetta">Cosa mostra</span>
                  <input
                    className="campo w-full"
                    defaultValue={f.alt}
                    maxLength={200}
                    placeholder="Es. Taglio e colore, prima e dopo"
                    onBlur={(e) => {
                      const alt = e.target.value.trim()
                      if (alt !== f.alt) void esegui('Salvo…', () => api.admin.descriviFoto(f.id, alt), 'Descrizione salvata.')
                    }}
                  />
                </label>
                <div className="mt-auto flex flex-wrap gap-2">
                  <button type="button" className="btn btn-secondario btn-piccolo" onClick={() => sposta(i, -1)} disabled={i === 0 || !!lavoro} aria-label={`Sposta prima la foto ${i + 1}`}>
                    ← Prima
                  </button>
                  <button type="button" className="btn btn-secondario btn-piccolo" onClick={() => sposta(i, 1)} disabled={i === foto.length - 1 || !!lavoro} aria-label={`Sposta dopo la foto ${i + 1}`}>
                    Dopo →
                  </button>
                  <button type="button" className="btn btn-pericolo btn-piccolo" onClick={() => togli(f)} disabled={!!lavoro}>
                    Togli
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {lavoro && <Avviso>{lavoro}</Avviso>}
      {esito && !lavoro && <Avviso tipo={esito.tipo}>{esito.testo}</Avviso>}

      {elenco.dati && foto.length < MAX_FOTO && (
        <label className="btn btn-primario cursor-pointer">
          Aggiungi foto
          <input type="file" accept="image/*" multiple className="sr-only" onChange={aggiungi} disabled={!!lavoro} />
        </label>
      )}
    </section>
  )
}
