import { useState, type FormEvent } from 'react'
import { api, ErroreApi } from '../api/client.ts'
import type { OperatoreAdmin, ServizioAdmin } from '../api/tipi.ts'
import { Area, Avviso, Input, Modale, Selezione } from '../componenti/ui.tsx'
import { oggiRoma, romaAIso } from '../lib/date.ts'
import { formatoDurata, formatoPrezzo } from '../lib/formato.ts'
import { idDi } from './dati.ts'

/** Il titolare inserisce a mano una prenotazione per chi non ha un account (telefono, di persona). */
export function NuovaPrenotazioneOspite({
  servizi,
  operatori,
  dataIniziale,
  onChiudi,
  onCreata,
}: {
  servizi: ServizioAdmin[]
  operatori: OperatoreAdmin[]
  dataIniziale?: string
  onChiudi: () => void
  onCreata: () => void
}) {
  const attivi = servizi.filter((s) => s.attivo)
  const [extra, setExtra] = useState<string[]>([])
  const [v, setV] = useState({
    servizio: '',
    operatore: '',
    data: dataIniziale ?? oggiRoma(),
    ora: '09:00',
    nome: '',
    telefono: '',
    note: '',
  })
  const [errori, setErrori] = useState<Record<string, string>>({})
  const [messaggio, setMessaggio] = useState('')
  const [invio, setInvio] = useState(false)

  const servizio = attivi.find((s) => s.id === v.servizio)
  const aggiunti = extra.map((id) => attivi.find((s) => s.id === id)).filter((s) => s !== undefined)
  const sa = (o: OperatoreAdmin, s: ServizioAdmin) => s.operatori.some((x) => idDi(x) === o.id)
  // Solo chi sa fare il servizio principale e tutti quelli aggiunti.
  const operatoriDelServizio = operatori.filter((o) => o.attivo && servizio && sa(o, servizio) && aggiunti.every((s) => sa(o, s)))
  // Servizi aggiungibili: quelli che almeno uno di questi operatori sa fare.
  const aggiungibili = servizio
    ? attivi.filter((s) => s.id !== servizio.id && operatori.some((o) => o.attivo && sa(o, servizio) && sa(o, s)))
    : []
  const totale = servizio
    ? {
        durata: [servizio, ...aggiunti].reduce((t, s) => t + s.durataMinuti, 0),
        prezzo: [servizio, ...aggiunti].reduce((t, s) => t + s.prezzoCent, 0),
      }
    : null
  const set = (k: keyof typeof v, valore: string) => {
    if (k === 'servizio') setExtra([])
    setV((s) => (k === 'servizio' ? { ...s, servizio: valore, operatore: '' } : { ...s, [k]: valore }))
  }
  const cambiaExtra = (id: string, si: boolean) => {
    setExtra((e) => (si ? [...e, id] : e.filter((x) => x !== id)).slice(0, 4))
    setV((s) => ({ ...s, operatore: '' })) // la lista di chi può farlo cambia
  }

  async function invia(e: FormEvent) {
    e.preventDefault()
    const err: Record<string, string> = {}
    if (!v.servizio) err.servizio = 'Scegli il servizio.'
    if (!v.operatore) err.operatore = "Scegli l'operatore."
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.data)) err.data = 'Scegli il giorno.'
    if (!/^\d{2}:\d{2}$/.test(v.ora)) err.ora = "Inserisci l'ora."
    if (!v.nome.trim()) err.nome = 'Inserisci il nome del cliente.'
    if (v.note.length > 500) err.note = 'Massimo 500 caratteri.'
    setErrori(err)
    setMessaggio('')
    if (Object.keys(err).length) return
    setInvio(true)
    try {
      await api.admin.creaPrenotazione({
        servizio: v.servizio,
        extra: extra.length ? extra : undefined,
        operatore: v.operatore,
        inizio: romaAIso(v.data, v.ora),
        note: v.note.trim() || undefined,
        ospite: { nome: v.nome.trim(), telefono: v.telefono.trim() },
      })
      onCreata()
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
    <Modale titolo="Nuova prenotazione" onChiudi={onChiudi}>
      <form onSubmit={invia} noValidate className="space-y-4">
        {messaggio && <Avviso tipo="errore">{messaggio}</Avviso>}
        <Selezione etichetta="Servizio" value={v.servizio} onChange={(e) => set('servizio', e.target.value)} errore={errori.servizio} required>
          <option value="">Scegli…</option>
          {attivi.map((s) => (
            <option key={s.id} value={s.id}>
              {s.nome} ({formatoDurata(s.durataMinuti)}, {formatoPrezzo(s.prezzoCent)})
            </option>
          ))}
        </Selezione>
        {aggiungibili.length > 0 && (
          <fieldset>
            <legend className="etichetta">Aggiungi anche (facoltativo)</legend>
            <div className="mt-1 grid gap-1 sm:grid-cols-2">
              {aggiungibili.map((s) => (
                <label key={s.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={extra.includes(s.id)}
                    disabled={!extra.includes(s.id) && extra.length >= 4}
                    onChange={(e) => cambiaExtra(s.id, e.target.checked)}
                  />
                  {s.nome} (+{formatoDurata(s.durataMinuti)}, +{formatoPrezzo(s.prezzoCent)})
                </label>
              ))}
            </div>
            {totale && extra.length > 0 && (
              <p className="mt-2 text-sm font-semibold">
                In tutto: {formatoDurata(totale.durata)} · {formatoPrezzo(totale.prezzo)}
              </p>
            )}
          </fieldset>
        )}
        <Selezione
          etichetta="Operatore"
          value={v.operatore}
          onChange={(e) => set('operatore', e.target.value)}
          errore={errori.operatore}
          disabled={!servizio}
          required
        >
          <option value="">{servizio ? 'Scegli…' : 'Prima scegli il servizio'}</option>
          {operatoriDelServizio.map((o) => (
            <option key={o.id} value={o.id}>
              {o.nome}
            </option>
          ))}
        </Selezione>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input etichetta="Giorno" type="date" value={v.data} onChange={(e) => set('data', e.target.value)} errore={errori.data} required />
          <Input etichetta="Ora" type="time" step={300} value={v.ora} onChange={(e) => set('ora', e.target.value)} errore={errori.ora} required />
        </div>
        <Input etichetta="Nome del cliente" value={v.nome} onChange={(e) => set('nome', e.target.value)} errore={errori.nome} required />
        <Input
          etichetta="Telefono"
          type="tel"
          value={v.telefono}
          onChange={(e) => set('telefono', e.target.value)}
          errore={errori['ospite.telefono'] ?? errori.telefono}
        />
        <Area etichetta="Note" maxLength={500} value={v.note} onChange={(e) => set('note', e.target.value)} errore={errori.note} />
        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" className="btn btn-secondario" onClick={onChiudi}>
            Annulla
          </button>
          <button type="submit" className="btn btn-primario" disabled={invio}>
            {invio ? 'Salvo…' : 'Crea prenotazione'}
          </button>
        </div>
      </form>
    </Modale>
  )
}
