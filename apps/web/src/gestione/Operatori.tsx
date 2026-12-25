import { useState, type FormEvent } from 'react'
import { api, ErroreApi } from '../api/client.ts'
import type { OperatoreAdmin, OperatoreInput, Orari } from '../api/tipi.ts'
import { Avviso, Casella, Caricamento, ErroreBox, Input, Modale, PallinoColore, Vuoto } from '../componenti/ui.tsx'
import { descriviFasce, ordinaOrari, orariVuoti, validaOrari } from '../lib/orari.ts'
import { ConfermaElimina } from './ConfermaElimina.tsx'
import { useOperatoriAdmin } from './dati.ts'
import { OrariEditor } from './OrariEditor.tsx'

export default function Operatori() {
  const operatori = useOperatoriAdmin()
  const [modifica, setModifica] = useState<OperatoreAdmin | 'nuovo' | null>(null)
  const [daEliminare, setDaEliminare] = useState<OperatoreAdmin | null>(null)

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">Operatori</h1>
        <button type="button" className="btn btn-primario" onClick={() => setModifica('nuovo')}>
          + Nuovo operatore
        </button>
      </div>
      {operatori.caricamento && !operatori.dati && <Caricamento />}
      {operatori.errore && <ErroreBox messaggio={operatori.errore} riprova={operatori.ricarica} />}
      {operatori.dati && operatori.dati.length === 0 && (
        <Vuoto titolo="Nessun operatore" testo="Aggiungi chi lavora con te: serve per poter prenotare." />
      )}
      {operatori.dati && operatori.dati.length > 0 && (
        <ul className="space-y-3">
          {operatori.dati.map((o) => (
            <li key={o.id} className="card flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="flex flex-wrap items-center gap-2 text-lg font-semibold">
                  <PallinoColore colore={o.colore} /> {o.nome}
                  {!o.attivo && <span className="chip bg-sabbia text-tenue">Non attivo</span>}
                </p>
                <p className="text-sm text-tenue">
                  {o.orari
                    ? `Orari propri: ${o.orari.filter((g) => g.fasce.length).length} giorni con fasce`
                    : "Segue gli orari dell'attività"}
                </p>
                {o.orari && (
                  <p className="text-xs text-tenue">
                    Lun: {descriviFasce(o.orari[0]?.fasce ?? [])}
                  </p>
                )}
              </div>
              <div className="flex gap-2">
                <button type="button" className="btn btn-secondario btn-piccolo" onClick={() => setModifica(o)}>
                  Modifica<span className="sr-only"> {o.nome}</span>
                </button>
                <button type="button" className="btn btn-secondario btn-piccolo text-rosso" onClick={() => setDaEliminare(o)}>
                  Elimina<span className="sr-only"> {o.nome}</span>
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {modifica && (
        <FormOperatore
          operatore={modifica === 'nuovo' ? null : modifica}
          onChiudi={() => setModifica(null)}
          onSalvato={operatori.ricarica}
        />
      )}
      {daEliminare && (
        <ConfermaElimina
          nome={daEliminare.nome}
          onChiudi={() => setDaEliminare(null)}
          elimina={() => api.admin.eliminaOperatore(daEliminare.id)}
          onFatto={operatori.ricarica}
        />
      )}
    </div>
  )
}

const COLORI_SUGGERITI = ['#b0502a', '#3f6b52', '#2f6f9f', '#8a5aa8', '#c28a1c', '#c2456e']

function FormOperatore({
  operatore,
  onChiudi,
  onSalvato,
}: {
  operatore: OperatoreAdmin | null
  onChiudi: () => void
  onSalvato: () => void
}) {
  const [nome, setNome] = useState(operatore?.nome ?? '')
  const [colore, setColore] = useState(operatore?.colore ?? COLORI_SUGGERITI[0])
  const [attivo, setAttivo] = useState(operatore?.attivo ?? true)
  const [orariPropri, setOrariPropri] = useState(operatore?.orari != null)
  const [orari, setOrari] = useState<Orari>(operatore?.orari ?? orariVuoti())
  const [errori, setErrori] = useState<Record<string, string>>({})
  const [messaggio, setMessaggio] = useState('')
  const [invio, setInvio] = useState(false)

  async function invia(e: FormEvent) {
    e.preventDefault()
    const err: Record<string, string> = {}
    if (!nome.trim() || nome.trim().length > 80) err.nome = 'Inserisci il nome (massimo 80 caratteri).'
    if (!/^#[0-9a-fA-F]{6}$/.test(colore)) err.colore = 'Scegli un colore.'
    const erroreOrari = orariPropri ? validaOrari(orari) : null
    if (erroreOrari) err.orari = erroreOrari
    setErrori(err)
    setMessaggio('')
    if (Object.keys(err).length) return
    const corpo: OperatoreInput = { nome: nome.trim(), colore, attivo, orari: orariPropri ? ordinaOrari(orari) : null }
    setInvio(true)
    try {
      if (operatore) await api.admin.aggiornaOperatore(operatore.id, corpo)
      else await api.admin.creaOperatore(corpo)
      onSalvato()
      onChiudi()
    } catch (x) {
      if (x instanceof ErroreApi) {
        setMessaggio(x.message)
        setErrori(x.campi ?? {})
      } else setMessaggio('Qualcosa è andato storto. Riprova.')
      setInvio(false)
    }
  }

  return (
    <Modale titolo={operatore ? 'Modifica operatore' : 'Nuovo operatore'} onChiudi={onChiudi} largo>
      <form onSubmit={invia} noValidate className="space-y-4">
        {messaggio && <Avviso tipo="errore">{messaggio}</Avviso>}
        <Input etichetta="Nome" value={nome} onChange={(e) => setNome(e.target.value)} errore={errori.nome} required />
        <div>
          <Input
            etichetta="Colore in agenda"
            type="color"
            className="h-11 w-24 p-1"
            value={colore}
            onChange={(e) => setColore(e.target.value)}
            errore={errori.colore}
          />
          <div className="mt-2 flex gap-2" role="group" aria-label="Colori suggeriti">
            {COLORI_SUGGERITI.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Colore ${c}`}
                aria-pressed={colore === c}
                className="size-8 rounded-full border-2 border-white outline outline-1 outline-tenue/40 aria-pressed:outline-3 aria-pressed:outline-inchiostro"
                style={{ background: c }}
                onClick={() => setColore(c)}
              />
            ))}
          </div>
        </div>
        <Casella etichetta="Attivo (prenotabile)" checked={attivo} onChange={(e) => setAttivo(e.target.checked)} />
        <Casella
          etichetta="Ha orari diversi da quelli dell'attività"
          checked={orariPropri}
          onChange={(e) => setOrariPropri(e.target.checked)}
        />
        {orariPropri && (
          <div>
            <OrariEditor valore={orari} onChange={setOrari} />
            {errori.orari && <p className="errore-campo">{errori.orari}</p>}
          </div>
        )}
        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" className="btn btn-secondario" onClick={onChiudi}>
            Annulla
          </button>
          <button type="submit" className="btn btn-primario" disabled={invio}>
            {invio ? 'Salvo…' : 'Salva'}
          </button>
        </div>
      </form>
    </Modale>
  )
}
