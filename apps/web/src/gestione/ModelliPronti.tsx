import { useState } from 'react'
import { api, ErroreApi } from '../api/client.ts'
import type { Modello } from '../api/tipi.ts'
import { Avviso, Casella, Modale } from '../componenti/ui.tsx'
import { ATTIVITA_AGGIORNATA } from '../hooks/useAttivita.ts'
import { oggiRoma } from '../lib/date.ts'
import { scaricaJson } from '../lib/file.ts'

// Testi delle schede: devono descrivere quello che carica creaDatiDiProva() nell'API (apps/api/src/lib/avvio.ts).
const MODELLI: { id: Modello; nome: string; testo: string; colori: [string, string, string] }[] = [
  {
    id: 'salone',
    nome: 'Salone (parrucchiere)',
    testo: 'Salone Aurora: Giulia e Marco, 5 servizi da taglio, piega e colore, colori terracotta.',
    colori: ['#a8471f', '#f6f1ea', '#241c17'],
  },
  {
    id: 'barbiere',
    nome: 'Barber shop',
    testo: 'Lama & Pettine: Luca e Andrea, 6 servizi da taglio, sfumatura e barba, colori da barbiere (rosso, nero e crema). Segnato come sito dimostrativo.',
    colori: ['#b3261e', '#141414', '#f3ede1'],
  },
]

/** Carica un sito già compilato (testi, orari, persone, listino) per provarlo o mostrarlo a un cliente. */
export function ModelliPronti({ onFatto }: { onFatto: () => void }) {
  const [scelto, setScelto] = useState<(typeof MODELLI)[number] | null>(null)
  const [esito, setEsito] = useState('')

  return (
    <section aria-labelledby="titolo-modelli" className="space-y-3">
      <h2 id="titolo-modelli" className="text-2xl">
        Modelli pronti
      </h2>
      <p className="text-tenue">
        Un sito già compilato in un clic: utile per provare o per mostrarlo a un possibile cliente. Poi cambi tutto
        come vuoi.
      </p>
      <ul className="grid gap-3 sm:grid-cols-2">
        {MODELLI.map((m) => (
          <li key={m.id} className="card flex flex-col gap-3">
            <div className="flex items-center gap-2" aria-hidden="true">
              {m.colori.map((c) => (
                <span key={c} className="size-5 rounded-full border border-black/20" style={{ background: c }} />
              ))}
            </div>
            <div className="flex-1">
              <h3 className="text-lg font-semibold">{m.nome}</h3>
              <p className="text-sm text-tenue">{m.testo}</p>
            </div>
            <button type="button" className="btn btn-secondario self-start" onClick={() => setScelto(m)}>
              Usa questo modello
            </button>
          </li>
        ))}
      </ul>
      {esito && <Avviso tipo="ok">{esito}</Avviso>}
      {scelto && (
        <ConfermaModello
          modello={scelto}
          onChiudi={() => setScelto(null)}
          onFatto={() => {
            setEsito(`Modello «${scelto.nome}» caricato. Apri il sito per vederlo.`)
            window.dispatchEvent(new Event(ATTIVITA_AGGIORNATA))
            onFatto()
          }}
        />
      )}
    </section>
  )
}

function ConfermaModello({
  modello,
  onChiudi,
  onFatto,
}: {
  modello: (typeof MODELLI)[number]
  onChiudi: () => void
  onFatto: () => void
}) {
  const [capito, setCapito] = useState(false)
  const [invio, setInvio] = useState(false)
  const [errore, setErrore] = useState('')
  const [backup, setBackup] = useState('')

  async function scaricaBackup() {
    setErrore('')
    try {
      scaricaJson(`backup-prenotazioni-${oggiRoma()}.json`, await api.admin.esporta())
      setBackup('Backup scaricato.')
    } catch (x) {
      setErrore(x instanceof ErroreApi ? x.message : 'Backup non riuscito.')
    }
  }

  async function conferma() {
    setInvio(true)
    setErrore('')
    try {
      await api.admin.applicaModello(modello.id)
      onFatto()
      onChiudi()
    } catch (x) {
      setErrore(x instanceof ErroreApi ? x.message : 'Qualcosa è andato storto. Riprova.')
      setInvio(false)
    }
  }

  return (
    <Modale titolo={`Usare il modello «${modello.nome}»?`} onChiudi={onChiudi}>
      <p>Verranno sostituiti con quelli del modello:</p>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        <li>nome, testi, orari e colori del sito;</li>
        <li>persone e listino;</li>
        <li>
          <strong>tutte le prenotazioni e le chiusure</strong>.
        </li>
      </ul>
      <p className="mt-3">Gli account restano: il tuo e quelli dei clienti.</p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn-secondario btn-piccolo" onClick={scaricaBackup}>
          Scarica prima un backup
        </button>
        {backup && <span className="text-sm text-salvia">{backup}</span>}
      </div>
      <div className="mt-4">
        <Casella
          etichetta="Ho capito: le prenotazioni di adesso verranno cancellate"
          checked={capito}
          onChange={(e) => setCapito(e.target.checked)}
        />
      </div>
      {errore && (
        <div className="mt-3">
          <Avviso tipo="errore">{errore}</Avviso>
        </div>
      )}
      <div className="mt-5 flex flex-wrap justify-end gap-3">
        <button type="button" className="btn btn-secondario" onClick={onChiudi}>
          Annulla
        </button>
        <button type="button" className="btn btn-pericolo" disabled={!capito || invio} onClick={conferma}>
          {invio ? 'Carico…' : 'Carica il modello'}
        </button>
      </div>
    </Modale>
  )
}
