import { useState } from 'react'
import { Link } from 'react-router'
import { api, ErroreApi } from '../api/client.ts'
import type { Prenotazione } from '../api/tipi.ts'
import { Avviso, BadgeStato, BarraPagine, Caricamento, ErroreBox, Modale, PallinoColore, Vuoto } from '../componenti/ui.tsx'
import { useAttivita } from '../hooks/useAttivita.ts'
import { useCarica } from '../hooks/useCarica.ts'
import { formatoDataLunga, formatoDurata, formatoOra, formatoPrezzo } from '../lib/formato.ts'

const PER_PAGINA = 10

export default function MiePrenotazioni() {
  const [quando, setQuando] = useState<'future' | 'passate'>('future')
  const [pagina, setPagina] = useState(1)
  const [daAnnullare, setDaAnnullare] = useState<Prenotazione | null>(null)
  const [esito, setEsito] = useState('')
  const att = useAttivita()
  const lista = useCarica(() => api.miePrenotazioni(quando, { pagina, perPagina: PER_PAGINA }), [quando, pagina])

  function cambia(q: 'future' | 'passate') {
    setQuando(q)
    setPagina(1)
    setEsito('')
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">Le mie prenotazioni</h1>
        <Link to="/prenota" className="btn btn-primario">
          Nuova prenotazione
        </Link>
      </div>

      <div role="group" aria-label="Quali prenotazioni mostrare" className="mb-4 flex gap-2">
        {(['future', 'passate'] as const).map((q) => (
          <button
            key={q}
            type="button"
            aria-pressed={quando === q}
            className={`btn btn-piccolo ${quando === q ? 'btn-primario' : 'btn-secondario'}`}
            onClick={() => cambia(q)}
          >
            {q === 'future' ? 'In arrivo' : 'Passate'}
          </button>
        ))}
      </div>

      {esito && (
        <div className="mb-4">
          <Avviso tipo="ok">{esito}</Avviso>
        </div>
      )}
      {lista.caricamento && !lista.dati && <Caricamento />}
      {lista.errore && <ErroreBox messaggio={lista.errore} riprova={lista.ricarica} />}
      {lista.dati && lista.dati.elementi.length === 0 && (
        <Vuoto
          titolo={quando === 'future' ? 'Nessuna prenotazione in arrivo' : 'Nessuna prenotazione passata'}
          testo={quando === 'future' ? 'Quando prenoti, la trovi qui.' : undefined}
          azione={
            quando === 'future' ? (
              <Link to="/prenota" className="btn btn-primario">
                Prenota ora
              </Link>
            ) : undefined
          }
        />
      )}
      {lista.dati && lista.dati.elementi.length > 0 && (
        <ul className="space-y-3">
          {lista.dati.elementi.map((p) => (
            <li key={p.id} className="card flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-lg font-semibold">{p.servizio.nome}</p>
                <p className="capitalize">
                  {formatoDataLunga(p.inizio)}, {formatoOra(p.inizio)}
                </p>
                <p className="flex items-center gap-2 text-sm text-tenue">
                  <PallinoColore colore={p.operatore.colore} /> {p.operatore.nome} · {formatoDurata(p.durataMinuti)} ·{' '}
                  {formatoPrezzo(p.prezzoCent)}
                </p>
                {p.note && <p className="mt-1 text-sm text-tenue">Note: {p.note}</p>}
              </div>
              <div className="flex w-full flex-row flex-wrap items-center justify-between gap-2 sm:w-auto sm:flex-col sm:items-end">
                <BadgeStato stato={p.stato} />
                {p.stato === 'confermata' &&
                  (p.annullabile ? (
                    <button type="button" className="btn btn-secondario btn-piccolo" onClick={() => setDaAnnullare(p)}>
                      Annulla
                    </button>
                  ) : (
                    quando === 'future' && (
                      <span className="text-xs text-tenue sm:max-w-48 sm:text-right">
                        Per annullare chiama{att.dati ? ` il ${att.dati.telefono}` : " l'attività"}
                      </span>
                    )
                  ))}
              </div>
            </li>
          ))}
        </ul>
      )}
      {lista.dati && <BarraPagine {...lista.dati} onCambia={setPagina} />}

      {daAnnullare && (
        <ConfermaAnnulla
          p={daAnnullare}
          onChiudi={() => setDaAnnullare(null)}
          onFatto={() => {
            setDaAnnullare(null)
            setEsito('Prenotazione annullata.')
            lista.ricarica()
          }}
        />
      )}
    </div>
  )
}

function ConfermaAnnulla({ p, onChiudi, onFatto }: { p: Prenotazione; onChiudi: () => void; onFatto: () => void }) {
  const [invio, setInvio] = useState(false)
  const [errore, setErrore] = useState('')
  async function annulla() {
    setInvio(true)
    setErrore('')
    try {
      await api.annullaPrenotazione(p.id)
      onFatto()
    } catch (x) {
      setErrore(x instanceof ErroreApi ? x.message : 'Qualcosa è andato storto. Riprova.')
      setInvio(false)
    }
  }
  return (
    <Modale titolo="Annullare la prenotazione?" onChiudi={onChiudi}>
      <p>
        {p.servizio.nome}, {formatoDataLunga(p.inizio)} alle {formatoOra(p.inizio)} con {p.operatore.nome}.
      </p>
      {errore && (
        <div className="mt-3">
          <Avviso tipo="errore">{errore}</Avviso>
        </div>
      )}
      <div className="mt-5 flex flex-wrap justify-end gap-3">
        <button type="button" className="btn btn-secondario" onClick={onChiudi}>
          No, la tengo
        </button>
        <button type="button" className="btn btn-pericolo" disabled={invio} onClick={annulla}>
          {invio ? 'Annullo…' : 'Sì, annulla'}
        </button>
      </div>
    </Modale>
  )
}
