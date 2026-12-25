import { useState, type FormEvent } from 'react'
import { api, comeElenco, ErroreApi } from '../api/client.ts'
import type { Chiusura, Impostazioni, Orari } from '../api/tipi.ts'
import { Avviso, Casella, Caricamento, ErroreBox, Input, Selezione, Vuoto } from '../componenti/ui.tsx'
import { useCarica } from '../hooks/useCarica.ts'
import { aggiungiGiorni, oggiRoma, romaAIso } from '../lib/date.ts'
import { formatoDataOra } from '../lib/formato.ts'
import { ordinaOrari, validaOrari } from '../lib/orari.ts'
import { operatoreChiusura, useOperatoriAdmin } from './dati.ts'
import { OrariEditor } from './OrariEditor.tsx'

export default function OrariChiusure() {
  return (
    <div className="space-y-10">
      <h1 className="text-3xl font-bold">Orari e chiusure</h1>
      <SezioneOrari />
      <SezioneChiusure />
    </div>
  )
}

function SezioneOrari() {
  const imp = useCarica(() => api.admin.impostazioni(), [])
  return (
    <section aria-labelledby="orari-att">
      <h2 id="orari-att" className="mb-3 text-2xl font-semibold">
        Orari di apertura
      </h2>
      {imp.caricamento && !imp.dati && <Caricamento />}
      {imp.errore && <ErroreBox messaggio={imp.errore} riprova={imp.ricarica} />}
      {imp.dati && <FormOrari impostazioni={imp.dati} />}
    </section>
  )
}

function FormOrari({ impostazioni }: { impostazioni: Impostazioni }) {
  const [orari, setOrari] = useState<Orari>(impostazioni.orari)
  const [esito, setEsito] = useState<{ tipo: 'ok' | 'errore'; testo: string } | null>(null)
  const [invio, setInvio] = useState(false)

  async function salva(e: FormEvent) {
    e.preventDefault()
    const errore = validaOrari(orari)
    if (errore) return setEsito({ tipo: 'errore', testo: errore })
    setInvio(true)
    setEsito(null)
    try {
      const salvati = await api.admin.salvaImpostazioni({ ...impostazioni, orari: ordinaOrari(orari) })
      setOrari(salvati.orari ?? orari)
      setEsito({ tipo: 'ok', testo: 'Orari salvati.' })
    } catch (x) {
      setEsito({ tipo: 'errore', testo: x instanceof ErroreApi ? x.message : 'Salvataggio non riuscito.' })
    } finally {
      setInvio(false)
    }
  }

  return (
    <form onSubmit={salva} className="space-y-4">
      <OrariEditor valore={orari} onChange={setOrari} />
      {esito && <Avviso tipo={esito.tipo}>{esito.testo}</Avviso>}
      <button type="submit" className="btn btn-primario" disabled={invio}>
        {invio ? 'Salvo…' : 'Salva orari'}
      </button>
    </form>
  )
}

function SezioneChiusure() {
  const operatori = useOperatoriAdmin()
  const oggi = oggiRoma()
  const lista = useCarica<Chiusura[]>(async () => comeElenco(await api.admin.chiusure(oggi, aggiungiGiorni(oggi, 365))), [oggi])
  const [eliminando, setEliminando] = useState('')
  const [errore, setErrore] = useState('')
  const nomeOp = (c: Chiusura) => {
    const id = operatoreChiusura(c)
    return id ? (operatori.dati?.find((o) => o.id === id)?.nome ?? 'Operatore') : "Tutta l'attività"
  }

  async function elimina(id: string) {
    setEliminando(id)
    setErrore('')
    try {
      await api.admin.eliminaChiusura(id)
      lista.ricarica()
    } catch (x) {
      setErrore(x instanceof ErroreApi ? x.message : 'Eliminazione non riuscita.')
    } finally {
      setEliminando('')
    }
  }

  return (
    <section aria-labelledby="chiusure">
      <h2 id="chiusure" className="mb-1 text-2xl font-semibold">
        Chiusure
      </h2>
      <p className="mb-4 text-tenue">Ferie, festivi e pause: in questi periodi non si può prenotare.</p>
      <FormChiusura operatori={operatori.dati ?? []} onCreata={lista.ricarica} />
      <h3 className="mb-3 mt-6 text-lg font-semibold">Chiusure in programma</h3>
      {errore && <Avviso tipo="errore">{errore}</Avviso>}
      {lista.caricamento && !lista.dati && <Caricamento />}
      {lista.errore && <ErroreBox messaggio={lista.errore} riprova={lista.ricarica} />}
      {lista.dati && lista.dati.length === 0 && <Vuoto titolo="Nessuna chiusura in programma" />}
      {lista.dati && lista.dati.length > 0 && (
        <ul className="space-y-2">
          {lista.dati.map((c) => (
            <li key={c.id} className="card flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-semibold">
                  {formatoDataOra(c.da)} → {formatoDataOra(c.a)}
                </p>
                <p className="text-sm text-tenue">
                  {nomeOp(c)}
                  {c.motivo ? ` · ${c.motivo}` : ''}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondario btn-piccolo text-rosso"
                disabled={eliminando === c.id}
                onClick={() => elimina(c.id)}
              >
                Elimina<span className="sr-only"> chiusura del {formatoDataOra(c.da)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function FormChiusura({
  operatori,
  onCreata,
}: {
  operatori: { id: string; nome: string }[]
  onCreata: () => void
}) {
  const vuoto = { operatore: '', da: oggiRoma(), a: oggiRoma(), tuttoGiorno: true, oraDa: '13:00', oraA: '15:00', motivo: '' }
  const [v, setV] = useState(vuoto)
  const [errori, setErrori] = useState<Record<string, string>>({})
  const [messaggio, setMessaggio] = useState('')
  const [conflitto, setConflitto] = useState(false)
  const [invio, setInvio] = useState(false)

  function costruisci() {
    const err: Record<string, string> = {}
    if (!v.da) err.da = 'Scegli il giorno di inizio.'
    if (!v.a) err.a = 'Scegli il giorno di fine.'
    if (v.da && v.a && v.a < v.da) err.a = 'La fine non può essere prima dell\'inizio.'
    if (!v.tuttoGiorno && v.da && v.a && v.da === v.a && v.oraA <= v.oraDa) err.oraA = "L'ora di fine deve essere dopo l'inizio."
    if (v.motivo.length > 200) err.motivo = 'Massimo 200 caratteri.'
    setErrori(err)
    if (Object.keys(err).length) return null
    return {
      operatore: v.operatore || null,
      motivo: v.motivo.trim(),
      da: romaAIso(v.da, v.tuttoGiorno ? '00:00' : v.oraDa),
      a: v.tuttoGiorno ? romaAIso(aggiungiGiorni(v.a, 1), '00:00') : romaAIso(v.a, v.oraA),
    }
  }

  async function crea(forza: boolean) {
    const corpo = costruisci()
    setMessaggio('')
    if (!corpo) return
    setInvio(true)
    try {
      await api.admin.creaChiusura(corpo, forza)
      setV(vuoto)
      setConflitto(false)
      onCreata()
    } catch (x) {
      if (x instanceof ErroreApi) {
        setMessaggio(x.message)
        setConflitto(x.status === 409 && !forza)
        if (x.campi) setErrori(x.campi)
      } else setMessaggio('Qualcosa è andato storto. Riprova.')
    } finally {
      setInvio(false)
    }
  }

  return (
    <form
      noValidate
      className="card space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        void crea(false)
      }}
    >
      <h3 className="text-lg font-semibold">Nuova chiusura</h3>
      <Selezione etichetta="Chi" value={v.operatore} onChange={(e) => setV({ ...v, operatore: e.target.value })}>
        <option value="">Tutta l'attività</option>
        {operatori.map((o) => (
          <option key={o.id} value={o.id}>
            {o.nome}
          </option>
        ))}
      </Selezione>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input etichetta="Dal giorno" type="date" value={v.da} onChange={(e) => setV({ ...v, da: e.target.value })} errore={errori.da} required />
        <Input etichetta="Al giorno (compreso)" type="date" value={v.a} onChange={(e) => setV({ ...v, a: e.target.value })} errore={errori.a} required />
      </div>
      <Casella etichetta="Tutto il giorno" checked={v.tuttoGiorno} onChange={(e) => setV({ ...v, tuttoGiorno: e.target.checked })} />
      {!v.tuttoGiorno && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Input etichetta="Dalle" type="time" value={v.oraDa} onChange={(e) => setV({ ...v, oraDa: e.target.value })} required />
          <Input etichetta="Alle" type="time" value={v.oraA} onChange={(e) => setV({ ...v, oraA: e.target.value })} errore={errori.oraA} required />
        </div>
      )}
      <Input etichetta="Motivo (facoltativo)" value={v.motivo} onChange={(e) => setV({ ...v, motivo: e.target.value })} errore={errori.motivo} maxLength={200} />
      {messaggio && <Avviso tipo="errore">{messaggio}</Avviso>}
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="btn btn-primario" disabled={invio}>
          {invio ? 'Salvo…' : 'Aggiungi chiusura'}
        </button>
        {conflitto && (
          <button type="button" className="btn btn-pericolo" disabled={invio} onClick={() => void crea(true)}>
            Crea comunque
          </button>
        )}
      </div>
      {conflitto && (
        <p className="text-sm text-tenue">
          «Crea comunque» salva la chiusura senza toccare le prenotazioni già confermate: dovrai avvisare tu i clienti.
        </p>
      )}
    </form>
  )
}
