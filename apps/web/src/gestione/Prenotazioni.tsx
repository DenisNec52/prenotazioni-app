import { useState, type FormEvent } from 'react'
import { api } from '../api/client.ts'
import type { Prenotazione, StatoPrenotazione } from '../api/tipi.ts'
import { BadgeStato, BarraPagine, Caricamento, ErroreBox, Input, Selezione, Vuoto } from '../componenti/ui.tsx'
import { useCarica } from '../hooks/useCarica.ts'
import { formatoDataOra, formatoPrezzo } from '../lib/formato.ts'
import { DettaglioPrenotazione } from './DettaglioPrenotazione.tsx'
import { nomePersona, useOperatoriAdmin } from './dati.ts'

const PER_PAGINA = 20
const VUOTI = { stato: '' as StatoPrenotazione | '', operatore: '', da: '', a: '', q: '' }

export default function Prenotazioni() {
  const [form, setForm] = useState(VUOTI)
  const [filtri, setFiltri] = useState(VUOTI) // applicati solo al clic su «Cerca»
  const [pagina, setPagina] = useState(1)
  const [aperta, setAperta] = useState<Prenotazione | null>(null)
  const operatori = useOperatoriAdmin()
  const lista = useCarica(() => api.admin.prenotazioni({ ...filtri, pagina, perPagina: PER_PAGINA }), [filtri, pagina])

  function cerca(e: FormEvent) {
    e.preventDefault()
    setPagina(1)
    setFiltri(form)
  }
  function azzera() {
    setForm(VUOTI)
    setFiltri(VUOTI)
    setPagina(1)
  }

  return (
    <div>
      <h1 className="mb-6 text-3xl font-bold">Prenotazioni</h1>
      <form onSubmit={cerca} className="card mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Input etichetta="Cerca cliente (nome o email)" type="search" value={form.q} onChange={(e) => setForm({ ...form, q: e.target.value })} />
        <Selezione etichetta="Stato" value={form.stato} onChange={(e) => setForm({ ...form, stato: e.target.value as StatoPrenotazione | '' })}>
          <option value="">Tutti</option>
          <option value="confermata">Confermata</option>
          <option value="completata">Completata</option>
          <option value="assente">Assente</option>
          <option value="annullata">Annullata</option>
        </Selezione>
        <Selezione etichetta="Operatore" value={form.operatore} onChange={(e) => setForm({ ...form, operatore: e.target.value })}>
          <option value="">Tutti</option>
          {(operatori.dati ?? []).map((o) => (
            <option key={o.id} value={o.id}>
              {o.nome}
            </option>
          ))}
        </Selezione>
        <Input etichetta="Dal giorno" type="date" value={form.da} onChange={(e) => setForm({ ...form, da: e.target.value })} />
        <Input etichetta="Al giorno" type="date" value={form.a} onChange={(e) => setForm({ ...form, a: e.target.value })} />
        <div className="flex items-end gap-2">
          <button type="submit" className="btn btn-primario">
            Cerca
          </button>
          <button type="button" className="btn btn-secondario" onClick={azzera}>
            Azzera
          </button>
        </div>
      </form>

      {lista.caricamento && !lista.dati && <Caricamento />}
      {lista.errore && <ErroreBox messaggio={lista.errore} riprova={lista.ricarica} />}
      {lista.dati && lista.dati.elementi.length === 0 && (
        <Vuoto titolo="Nessuna prenotazione trovata" testo="Prova a cambiare i filtri." />
      )}
      {lista.dati && lista.dati.elementi.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-sabbia bg-carta" aria-busy={lista.caricamento}>
          <table className="tabella w-full">
            <caption className="sr-only">Elenco prenotazioni</caption>
            <thead>
              <tr>
                <th scope="col">Quando</th>
                <th scope="col">Cliente</th>
                <th scope="col">Servizio</th>
                <th scope="col">Operatore</th>
                <th scope="col">Prezzo</th>
                <th scope="col">Stato</th>
              </tr>
            </thead>
            <tbody>
              {lista.dati.elementi.map((p) => (
                <tr key={p.id}>
                  <td className="whitespace-nowrap">
                    <button type="button" className="link" onClick={() => setAperta(p)}>
                      {formatoDataOra(p.inizio)}
                    </button>
                  </td>
                  <td>{nomePersona(p)}</td>
                  <td>{p.servizio.nome}</td>
                  <td>{p.operatore.nome}</td>
                  <td className="whitespace-nowrap">{formatoPrezzo(p.prezzoCent)}</td>
                  <td>
                    <BadgeStato stato={p.stato} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {lista.dati && <BarraPagine {...lista.dati} onCambia={setPagina} />}
      {aperta && <DettaglioPrenotazione p={aperta} onChiudi={() => setAperta(null)} onCambiata={lista.ricarica} />}
    </div>
  )
}
