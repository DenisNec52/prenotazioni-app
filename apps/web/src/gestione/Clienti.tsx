import { useState, type FormEvent } from 'react'
import { api } from '../api/client.ts'
import { BarraPagine, Caricamento, ErroreBox, Input, Vuoto } from '../componenti/ui.tsx'
import { useCarica } from '../hooks/useCarica.ts'
import { formatoData } from '../lib/formato.ts'

const PER_PAGINA = 20

export default function Clienti() {
  const [testo, setTesto] = useState('')
  const [q, setQ] = useState('')
  const [pagina, setPagina] = useState(1)
  const lista = useCarica(() => api.admin.clienti(q, { pagina, perPagina: PER_PAGINA }), [q, pagina])

  function cerca(e: FormEvent) {
    e.preventDefault()
    setPagina(1)
    setQ(testo.trim())
  }

  return (
    <div>
      <h1 className="mb-6 text-3xl font-bold">Clienti</h1>
      <form onSubmit={cerca} className="card mb-6 flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1">
          <Input etichetta="Cerca per nome o email" type="search" value={testo} onChange={(e) => setTesto(e.target.value)} />
        </div>
        <button type="submit" className="btn btn-primario">
          Cerca
        </button>
      </form>
      {lista.caricamento && !lista.dati && <Caricamento />}
      {lista.errore && <ErroreBox messaggio={lista.errore} riprova={lista.ricarica} />}
      {lista.dati && lista.dati.elementi.length === 0 && <Vuoto titolo="Nessun cliente trovato" />}
      {lista.dati && lista.dati.elementi.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-sabbia bg-carta" aria-busy={lista.caricamento}>
          <table className="tabella w-full">
            <caption className="sr-only">Elenco clienti</caption>
            <thead>
              <tr>
                <th scope="col">Nome</th>
                <th scope="col">Email</th>
                <th scope="col">Telefono</th>
                <th scope="col">Prenotazioni</th>
                <th scope="col">Ultima visita</th>
              </tr>
            </thead>
            <tbody>
              {lista.dati.elementi.map((c) => (
                <tr key={c.id}>
                  <td className="font-semibold">{c.nome}</td>
                  <td>{c.email}</td>
                  <td>{c.telefono || '—'}</td>
                  <td>{c.prenotazioni}</td>
                  <td className="whitespace-nowrap">{c.ultimaVisita ? formatoData(c.ultimaVisita) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {lista.dati && <BarraPagine {...lista.dati} onCambia={setPagina} />}
    </div>
  )
}
