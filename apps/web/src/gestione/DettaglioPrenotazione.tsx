import { useState } from 'react'
import { api, ErroreApi } from '../api/client.ts'
import type { Prenotazione, StatoPrenotazione } from '../api/tipi.ts'
import type { ReactNode } from 'react'
import { Avviso, BadgeStato, Modale, PallinoColore } from '../componenti/ui.tsx'
import { formatoDataLunga, formatoDurata, formatoOra, formatoPrezzo, nomeStato } from '../lib/formato.ts'

// Passaggi di stato proposti dalla UI (la regola vera la applica il server).
const TRANSIZIONI: Record<StatoPrenotazione, StatoPrenotazione[]> = {
  confermata: ['completata', 'assente', 'annullata'],
  completata: ['assente', 'confermata'],
  assente: ['completata', 'confermata'],
  annullata: [],
}

export function DettaglioPrenotazione({
  p,
  onChiudi,
  onCambiata,
}: {
  p: Prenotazione
  onChiudi: () => void
  onCambiata: () => void
}) {
  const [invio, setInvio] = useState(false)
  const [errore, setErrore] = useState('')
  const [daConfermare, setDaConfermare] = useState<StatoPrenotazione | null>(null)

  async function cambia(stato: StatoPrenotazione) {
    setInvio(true)
    setErrore('')
    try {
      await api.admin.cambiaStato(p.id, stato)
      onCambiata()
      onChiudi()
    } catch (x) {
      setErrore(x instanceof ErroreApi ? x.message : 'Qualcosa è andato storto. Riprova.')
      setInvio(false)
      setDaConfermare(null)
    }
  }

  const persona = p.cliente ?? p.ospite
  return (
    <Modale titolo="Dettaglio prenotazione" onChiudi={onChiudi}>
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <p className="text-lg font-semibold">{p.servizio.nome}</p>
          <BadgeStato stato={p.stato} />
        </div>
        <dl className="grid gap-3 sm:grid-cols-2">
          <Dato titolo="Quando" valore={`${formatoDataLunga(p.inizio)}, ${formatoOra(p.inizio)}–${formatoOra(p.fine)}`} />
          <Dato
            titolo="Operatore"
            valore={
              <span className="inline-flex items-center gap-2">
                <PallinoColore colore={p.operatore.colore} /> {p.operatore.nome}
              </span>
            }
          />
          <Dato titolo="Cliente" valore={persona?.nome ?? 'Ospite'} />
          <Dato titolo="Telefono" valore={persona?.telefono || 'Non indicato'} />
          {p.cliente && <Dato titolo="Email" valore={p.cliente.email} />}
          {!p.cliente && <Dato titolo="Tipo" valore="Ospite (senza account)" />}
          <Dato titolo="Durata e prezzo" valore={`${formatoDurata(p.durataMinuti)} · ${formatoPrezzo(p.prezzoCent)}`} />
          {p.note && <Dato titolo="Note" valore={p.note} />}
        </dl>

        {errore && <Avviso tipo="errore">{errore}</Avviso>}

        {TRANSIZIONI[p.stato].length > 0 && (
          <div>
            <p className="etichetta">Cambia stato</p>
            {daConfermare ? (
              <div className="rounded-md border border-rosso/40 bg-rosso-chiaro p-3">
                <p className="mb-3 font-semibold text-rosso">
                  Annullare la prenotazione? L'orario tornerà libero.
                </p>
                <div className="flex gap-2">
                  <button type="button" className="btn btn-pericolo btn-piccolo" disabled={invio} onClick={() => cambia(daConfermare)}>
                    Sì, annulla
                  </button>
                  <button type="button" className="btn btn-secondario btn-piccolo" onClick={() => setDaConfermare(null)}>
                    No
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {TRANSIZIONI[p.stato].map((s) => (
                  <button
                    key={s}
                    type="button"
                    disabled={invio}
                    className={`btn btn-piccolo ${s === 'annullata' ? 'btn-secondario text-rosso' : 'btn-secondario'}`}
                    onClick={() => (s === 'annullata' ? setDaConfermare(s) : cambia(s))}
                  >
                    {s === 'confermata' ? 'Riporta a confermata' : `Segna come ${nomeStato(s).toLowerCase()}`}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Modale>
  )
}

function Dato({ titolo, valore }: { titolo: string; valore: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-tenue">{titolo}</dt>
      <dd className="font-semibold">{valore}</dd>
    </div>
  )
}
