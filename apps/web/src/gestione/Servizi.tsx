import { useState, type FormEvent } from 'react'
import { api, ErroreApi } from '../api/client.ts'
import type { OperatoreAdmin, ServizioAdmin, ServizioInput } from '../api/tipi.ts'
import { Area, Avviso, Casella, Caricamento, ErroreBox, Input, Modale, Vuoto } from '../componenti/ui.tsx'
import { ConfermaElimina } from './ConfermaElimina.tsx'
import { useAttivita } from '../hooks/useAttivita.ts'
import { centesimiInEuro, euroInCentesimi, formatoDurata, formatoPrezzo } from '../lib/formato.ts'
import { idDi, useOperatoriAdmin, useServiziAdmin } from './dati.ts'

export default function Servizi() {
  const servizi = useServiziAdmin()
  const operatori = useOperatoriAdmin()
  const att = useAttivita()
  const [modifica, setModifica] = useState<ServizioAdmin | 'nuovo' | null>(null)
  const [daEliminare, setDaEliminare] = useState<ServizioAdmin | null>(null)

  const caricando = (servizi.caricamento && !servizi.dati) || (operatori.caricamento && !operatori.dati)
  const errore = servizi.errore ?? operatori.errore
  const nomiOperatori = (s: ServizioAdmin) =>
    (operatori.dati ?? [])
      .filter((o) => s.operatori.some((x) => idDi(x) === o.id))
      .map((o) => o.nome)
      .join(', ')

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">Servizi</h1>
        <button type="button" className="btn btn-primario" onClick={() => setModifica('nuovo')} disabled={!operatori.dati}>
          + Nuovo servizio
        </button>
      </div>
      {caricando && <Caricamento />}
      {errore && <ErroreBox messaggio={errore} riprova={() => { servizi.ricarica(); operatori.ricarica() }} />}
      {servizi.dati && servizi.dati.length === 0 && (
        <Vuoto titolo="Nessun servizio" testo="Crea il primo servizio per iniziare a ricevere prenotazioni." />
      )}
      {servizi.dati && servizi.dati.length > 0 && (
        <ul className="space-y-3">
          {[...servizi.dati]
            .sort((a, b) => a.ordine - b.ordine)
            .map((s) => (
              <li key={s.id} className="card flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="flex flex-wrap items-center gap-2 text-lg font-semibold">
                    {s.nome}
                    {!s.attivo && <span className="chip bg-sabbia text-tenue">Non attivo</span>}
                  </p>
                  <p className="text-sm text-tenue">
                    {formatoDurata(s.durataMinuti)} · {formatoPrezzo(s.prezzoCent)} · {nomiOperatori(s) || 'nessun operatore'}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button type="button" className="btn btn-secondario btn-piccolo" onClick={() => setModifica(s)}>
                    Modifica<span className="sr-only"> {s.nome}</span>
                  </button>
                  <button type="button" className="btn btn-secondario btn-piccolo text-rosso" onClick={() => setDaEliminare(s)}>
                    Elimina<span className="sr-only"> {s.nome}</span>
                  </button>
                </div>
              </li>
            ))}
        </ul>
      )}

      {modifica && operatori.dati && (
        <FormServizio
          servizio={modifica === 'nuovo' ? null : modifica}
          operatori={operatori.dati.filter((o) => o.attivo)}
          passo={att.dati?.passoMinuti ?? 5}
          ordineSuccessivo={(servizi.dati?.reduce((m, s) => Math.max(m, s.ordine), 0) ?? 0) + 1}
          onChiudi={() => setModifica(null)}
          onSalvato={servizi.ricarica}
        />
      )}
      {daEliminare && (
        <ConfermaElimina
          nome={daEliminare.nome}
          onChiudi={() => setDaEliminare(null)}
          elimina={() => api.admin.eliminaServizio(daEliminare.id)}
          onFatto={servizi.ricarica}
        />
      )}
    </div>
  )
}

function FormServizio({
  servizio,
  operatori,
  passo,
  ordineSuccessivo,
  onChiudi,
  onSalvato,
}: {
  servizio: ServizioAdmin | null
  operatori: OperatoreAdmin[]
  passo: number
  ordineSuccessivo: number
  onChiudi: () => void
  onSalvato: () => void
}) {
  const [v, setV] = useState({
    nome: servizio?.nome ?? '',
    descrizione: servizio?.descrizione ?? '',
    durata: String(servizio?.durataMinuti ?? 30),
    prezzo: centesimiInEuro(servizio?.prezzoCent ?? 0),
    ordine: String(servizio?.ordine ?? ordineSuccessivo),
    attivo: servizio?.attivo ?? true,
    operatori: servizio ? servizio.operatori.map(idDi) : ([] as string[]),
  })
  const [errori, setErrori] = useState<Record<string, string>>({})
  const [messaggio, setMessaggio] = useState('')
  const [invio, setInvio] = useState(false)

  const alterna = (id: string) =>
    setV((s) => ({ ...s, operatori: s.operatori.includes(id) ? s.operatori.filter((x) => x !== id) : [...s.operatori, id] }))

  async function invia(e: FormEvent) {
    e.preventDefault()
    const err: Record<string, string> = {}
    const durata = Number(v.durata)
    const prezzo = euroInCentesimi(v.prezzo)
    const ordine = Number(v.ordine)
    if (!v.nome.trim()) err.nome = 'Inserisci il nome.'
    if (!Number.isInteger(durata) || durata < 5 || durata > 480) err.durataMinuti = 'La durata va da 5 a 480 minuti.'
    else if (durata % passo !== 0) err.durataMinuti = `La durata deve essere un multiplo di ${passo} minuti.`
    if (prezzo === null) err.prezzoCent = 'Inserisci un prezzo valido, ad esempio 25,00.'
    if (!Number.isInteger(ordine) || ordine < 0) err.ordine = "Inserisci un numero (0 o più)."
    if (v.operatori.length === 0) err.operatori = 'Scegli almeno un operatore.'
    setErrori(err)
    setMessaggio('')
    if (Object.keys(err).length) return
    const corpo: ServizioInput = {
      nome: v.nome.trim(),
      descrizione: v.descrizione.trim(),
      durataMinuti: durata,
      prezzoCent: prezzo!,
      operatori: v.operatori,
      attivo: v.attivo,
      ordine,
    }
    setInvio(true)
    try {
      if (servizio) await api.admin.aggiornaServizio(servizio.id, corpo)
      else await api.admin.creaServizio(corpo)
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
    <Modale titolo={servizio ? 'Modifica servizio' : 'Nuovo servizio'} onChiudi={onChiudi}>
      <form onSubmit={invia} noValidate className="space-y-4">
        {messaggio && <Avviso tipo="errore">{messaggio}</Avviso>}
        <Input etichetta="Nome" value={v.nome} onChange={(e) => setV({ ...v, nome: e.target.value })} errore={errori.nome} required />
        <Area etichetta="Descrizione" value={v.descrizione} onChange={(e) => setV({ ...v, descrizione: e.target.value })} errore={errori.descrizione} />
        <div className="grid gap-4 sm:grid-cols-3">
          <Input
            etichetta="Durata (minuti)"
            type="number"
            inputMode="numeric"
            min={5}
            max={480}
            step={passo}
            value={v.durata}
            onChange={(e) => setV({ ...v, durata: e.target.value })}
            errore={errori.durataMinuti}
            required
          />
          <Input
            etichetta="Prezzo (€)"
            inputMode="decimal"
            value={v.prezzo}
            onChange={(e) => setV({ ...v, prezzo: e.target.value })}
            errore={errori.prezzoCent}
            required
          />
          <Input
            etichetta="Posizione nell'elenco"
            type="number"
            inputMode="numeric"
            min={0}
            value={v.ordine}
            onChange={(e) => setV({ ...v, ordine: e.target.value })}
            errore={errori.ordine}
          />
        </div>
        <fieldset>
          <legend className="etichetta">Chi lo esegue</legend>
          {operatori.length === 0 && <p className="text-tenue">Crea prima almeno un operatore.</p>}
          {operatori.map((o) => (
            <Casella key={o.id} etichetta={o.nome} checked={v.operatori.includes(o.id)} onChange={() => alterna(o.id)} />
          ))}
          {errori.operatori && <p className="errore-campo">{errori.operatori}</p>}
        </fieldset>
        <Casella etichetta="Prenotabile online (attivo)" checked={v.attivo} onChange={(e) => setV({ ...v, attivo: e.target.checked })} />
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
