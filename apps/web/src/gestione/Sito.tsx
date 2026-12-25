import { useState, type FormEvent } from 'react'
import { api, ErroreApi } from '../api/client.ts'
import { TEMI, type Sito, type Tema } from '../api/tipi.ts'
import { Area, Avviso, Caricamento, Casella, ErroreBox, Input } from '../componenti/ui.tsx'
import { useCarica } from '../hooks/useCarica.ts'
import { ATTIVITA_AGGIORNATA } from '../hooks/useAttivita.ts'
import { GalleriaAdmin } from './GalleriaAdmin.tsx'
import { ModelliPronti } from './ModelliPronti.tsx'

// Limiti di caratteri per i campi del sito: slogan, chi siamo, avviso e piè di pagina. Aiuta a evitare testi troppo lunghi.
const LIMITI = { slogan: 120, chiSiamo: 2000, avviso: 200, piePagina: 200 } as const

// Elenco dei temi disponibili con i loro nomi e colori. I colori vengono usati per il design del sito.
const NOMI_TEMI: Record<Tema, { nome: string; colori: [string, string, string] }> = {
  terra: { nome: 'Terracotta', colori: ['#b0502a', '#f3e8dc', '#2b211b'] },
  salvia: { nome: 'Salvia', colori: ['#3f6b52', '#e7efe8', '#1f2a24'] },
  notte: { nome: 'Notte', colori: ['#c8a35a', '#1d1f24', '#f1ece2'] },
  cipria: { nome: 'Cipria', colori: ['#a8556b', '#f7e9ec', '#2e2226'] },
  barbiere: { nome: 'Barbiere', colori: ['#b3261e', '#141414', '#f3ede1'] },
}

// Componente principale per la gestione delle impostazioni del sito. Carica i dati e mostra il form per modificarli.
export default function SitoAdmin() {
  const imp = useCarica(() => api.admin.impostazioni(), [])
  return (
    <div className="space-y-10">
      <div>
        <h1 className="text-3xl font-bold">Il tuo sito</h1>
        <p className="mt-1 text-tenue">
          Qui cambi testi e colori della pagina pubblica. Le modifiche si vedono subito dopo il salvataggio.
        </p>
        <p className="mt-2">
          <a href="/" target="_blank" rel="noopener" className="font-medium underline">
            Apri il sito in una nuova scheda
          </a>
        </p>
      </div>
      <ModelliPronti onFatto={imp.ricarica} />
      <h2 className="text-2xl">Testi e colori</h2>
      {imp.caricamento && !imp.dati && <Caricamento />}
      {imp.errore && <ErroreBox messaggio={imp.errore} riprova={imp.ricarica} />}
      {/* key: dopo un modello caricato il modulo riparte dai nuovi valori. */}
      {imp.dati && <FormSito key={JSON.stringify(imp.dati.sito)} iniziale={imp.dati.sito} />}
      <GalleriaAdmin />
    </div>
  )
}

function FormSito({ iniziale }: { iniziale: Sito }) {
  const [v, setV] = useState<Sito>(iniziale)
  const [errori, setErrori] = useState<Record<string, string>>({})
  const [esito, setEsito] = useState<{ tipo: 'ok' | 'errore'; testo: string } | null>(null)
  const [invio, setInvio] = useState(false)

  const campo = (k: keyof typeof LIMITI | 'instagram', aiuto?: string) => {
    const max = k === 'instagram' ? null : LIMITI[k]
    const conta = max ? `${v[k].length}/${max}` : ''
    return {
      value: v[k],
      onChange: (e: { target: { value: string } }) => setV((s) => ({ ...s, [k]: e.target.value })),
      errore: errori[k],
      aiuto: [aiuto, conta].filter(Boolean).join(' · ') || undefined,
    }
  }

  // Salva le modifiche al sito: toglie gli spazi ai bordi, controlla i limiti e i formati, e invia i dati all'API.
  async function salva(e: FormEvent) {
    e.preventDefault()
    const dati: Sito = {
      ...v,
      slogan: v.slogan.trim(),
      chiSiamo: v.chiSiamo.trim(),
      avviso: v.avviso.trim(),
      instagram: v.instagram.trim(),
      piePagina: v.piePagina.trim(),
    }
    const err: Record<string, string> = {}
    for (const k of Object.keys(LIMITI) as (keyof typeof LIMITI)[])
      if (dati[k].length > LIMITI[k]) err[k] = `Al massimo ${LIMITI[k]} caratteri.`
    if (dati.instagram) {
      let ok = false
      try {
        const u = new URL(dati.instagram)
        ok = u.protocol === 'https:' && ['instagram.com', 'www.instagram.com'].includes(u.hostname)
      } catch {
        ok = false
      }
      if (!ok) err.instagram = 'Inserisci un link che inizia con https://instagram.com/'
    }
    setErrori(err)
    setEsito(null)
    if (Object.keys(err).length) return
    setInvio(true)
    try {
      const salvato = await api.admin.salvaSito(dati)
      setV(salvato)
      setEsito({ tipo: 'ok', testo: 'Sito salvato.' })
      window.dispatchEvent(new Event(ATTIVITA_AGGIORNATA))
    } catch (x) {
      if (x instanceof ErroreApi) {
        setEsito({ tipo: 'errore', testo: x.message })
        setErrori(x.campi ?? {})
      } else setEsito({ tipo: 'errore', testo: 'Salvataggio non riuscito.' })
    } finally {
      setInvio(false)
    }
  }

  return (
    <form onSubmit={salva} noValidate className="card space-y-4">
      <Input etichetta="Frase principale" {...campo('slogan', 'La frase grande che compare nella pagina iniziale.')} />
      <Area etichetta="Chi siamo" rows={6} {...campo('chiSiamo', 'Due righe per presentarti ai clienti.')} />
      <Input
        etichetta="Avviso in evidenza"
        {...campo('avviso', 'Compare in cima a ogni pagina, ad esempio "Chiusi per ferie dal 10 al 20 agosto". Lascia vuoto per nasconderlo.')}
      />
      <Input etichetta="Link Instagram" type="url" placeholder="https://instagram.com/…" {...campo('instagram')} />
      <Input etichetta="Nota a piè di pagina" {...campo('piePagina')} />

      <fieldset>
        <legend className="etichetta">Colori del sito</legend>
          <p className="mb-2 text-sm text-tenue">Ogni tema ha una versione chiara e una scura: il sito usa quella del telefono o del computer di chi lo apre.</p>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          {TEMI.map((t) => {
            const { nome, colori } = NOMI_TEMI[t]
            const scelto = v.tema === t
            return (
              <label
                key={t}
                className={`flex cursor-pointer items-center gap-3 rounded-md border p-3 focus-within:ring-2 ${scelto ? 'border-2 font-semibold' : 'border-sabbia'}`}
              >
                <input
                  type="radio"
                  name="tema"
                  value={t}
                  checked={scelto}
                  onChange={() => setV((s) => ({ ...s, tema: t }))}
                />
                <span className="flex gap-1" aria-hidden="true">
                  {colori.map((c) => (
                    <span key={c} className="h-6 w-6 rounded-full border border-black/10" style={{ backgroundColor: c }} />
                  ))}
                </span>
                <span>{nome}</span>
              </label>
            )
          })}
        </div>
        {errori.tema && <p className="mt-1 text-sm text-rosso">{errori.tema}</p>}
      </fieldset>

      <div>
        <Casella
          etichetta="Sito dimostrativo"
          checked={v.demo}
          onChange={(e) => setV((s) => ({ ...s, demo: e.target.checked }))}
        />
        <p className="mt-1 text-sm text-tenue">
          Per far vedere il sito a un possibile cliente: in cima a ogni pagina compare «Sito dimostrativo, le
          prenotazioni non sono reali» e Google non lo mette nei risultati.
        </p>
      </div>

      {esito && <Avviso tipo={esito.tipo}>{esito.testo}</Avviso>}
      <button type="submit" className="btn btn-primario" disabled={invio}>
        {invio ? 'Salvo…' : 'Salva il sito'}
      </button>
    </form>
  )
}
