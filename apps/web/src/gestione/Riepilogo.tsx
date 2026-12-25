import { useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api/client.ts'
import type { Prenotazione } from '../api/tipi.ts'
import { Caricamento, ErroreBox, PallinoColore, Vuoto } from '../componenti/ui.tsx'
import { useCarica } from '../hooks/useCarica.ts'
import { formatoDataOra, formatoPrezzo } from '../lib/formato.ts'
import { AppTelefono } from './AppTelefono.tsx'
import { DettaglioPrenotazione } from './DettaglioPrenotazione.tsx'
import { nomePersona } from './dati.ts'

export default function Riepilogo() {
  const r = useCarica(() => api.admin.riepilogo(), [])
  const [aperta, setAperta] = useState<Prenotazione | null>(null)

  return (
    <div>
      <h1 className="mb-6 text-3xl font-bold">Riepilogo</h1>
      <div className="mb-8">
        <AppTelefono />
      </div>
      {r.caricamento && !r.dati && <Caricamento />}
      {r.errore && <ErroreBox messaggio={r.errore} riprova={r.ricarica} />}
      {r.dati && (
        <div className="space-y-8">
          <dl className="grid gap-3 sm:grid-cols-3">
            <Numero titolo="Appuntamenti oggi" valore={String(r.dati.oggi)} />
            <Numero titolo="Questa settimana" valore={String(r.dati.settimana)} />
            <Numero titolo="Incasso della settimana" valore={formatoPrezzo(r.dati.incassoSettimanaCent)} />
          </dl>
          <section aria-labelledby="prossime">
            <div className="mb-3 flex items-center justify-between">
              <h2 id="prossime" className="text-xl font-semibold">
                Prossimi appuntamenti
              </h2>
              <Link to="/gestione/agenda" className="link">
                Apri l'agenda
              </Link>
            </div>
            {r.dati.prossime.length === 0 ? (
              <Vuoto titolo="Nessun appuntamento in arrivo" />
            ) : (
              <ul className="space-y-2">
                {r.dati.prossime.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => setAperta(p)}
                      className="card flex w-full items-center justify-between gap-3 text-left hover:border-terra"
                    >
                      <span>
                        <span className="block font-semibold">{nomePersona(p)}</span>
                        <span className="block text-sm text-tenue">
                          {p.servizio.nome} · {formatoDataOra(p.inizio)}
                        </span>
                      </span>
                      <span className="flex items-center gap-2 text-sm">
                        <PallinoColore colore={p.operatore.colore} /> {p.operatore.nome}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
      {aperta && <DettaglioPrenotazione p={aperta} onChiudi={() => setAperta(null)} onCambiata={r.ricarica} />}
    </div>
  )
}

function Numero({ titolo, valore }: { titolo: string; valore: string }) {
  return (
    <div className="card">
      <dt className="text-sm text-tenue">{titolo}</dt>
      <dd className="mt-1 font-titoli text-3xl font-bold text-terra-scura">{valore}</dd>
    </div>
  )
}
