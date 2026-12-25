import { useState, type FormEvent } from 'react'
import { api, ErroreApi } from '../api/client.ts'
import type { Impostazioni } from '../api/tipi.ts'
import { Area, Avviso, Casella, Caricamento, ErroreBox, Input } from '../componenti/ui.tsx'
import { useCarica } from '../hooks/useCarica.ts'
import { scaricaJson } from '../lib/file.ts'
import { oggiRoma } from '../lib/date.ts'

export default function ImpostazioniBackup() {
  const imp = useCarica(() => api.admin.impostazioni(), [])
  return (
    <div className="space-y-10">
      <h1 className="text-3xl font-bold">Impostazioni e backup</h1>
      <section aria-labelledby="imp">
        <h2 id="imp" className="mb-3 text-2xl font-semibold">
          Impostazioni dell'attività
        </h2>
        {imp.caricamento && !imp.dati && <Caricamento />}
        {imp.errore && <ErroreBox messaggio={imp.errore} riprova={imp.ricarica} />}
        {imp.dati && <FormImpostazioni iniziali={imp.dati} />}
      </section>
      <Backup />
    </div>
  )
}

const numero = (t: string) => (t.trim() === '' ? NaN : Number(t))

function FormImpostazioni({ iniziali }: { iniziali: Impostazioni }) {
  const [v, setV] = useState({
    nome: iniziali.nome,
    descrizione: iniziali.descrizione,
    indirizzo: iniziali.indirizzo,
    telefono: iniziali.telefono,
    passoMinuti: String(iniziali.passoMinuti),
    anticipoMinimoMinuti: String(iniziali.anticipoMinimoMinuti),
    prenotabileFinoGiorni: String(iniziali.prenotabileFinoGiorni),
    annullabileFinoMinuti: String(iniziali.annullabileFinoMinuti),
  })
  const [errori, setErrori] = useState<Record<string, string>>({})
  const [esito, setEsito] = useState<{ tipo: 'ok' | 'errore'; testo: string } | null>(null)
  const [invio, setInvio] = useState(false)
  const campo = (k: keyof typeof v) => ({
    value: v[k],
    onChange: (e: { target: { value: string } }) => setV((s) => ({ ...s, [k]: e.target.value })),
    errore: errori[k],
  })

  async function salva(e: FormEvent) {
    e.preventDefault()
    const err: Record<string, string> = {}
    if (!v.nome.trim()) err.nome = "Inserisci il nome dell'attività."
    const intero = (k: keyof typeof v, min: number, max: number, msg: string) => {
      const n = numero(v[k])
      if (!Number.isInteger(n) || n < min || n > max) err[k] = msg
      return n
    }
    const passo = intero('passoMinuti', 5, 120, 'Da 5 a 120 minuti.')
    const anticipo = intero('anticipoMinimoMinuti', 0, 10080, 'Da 0 a 10080 minuti (una settimana).')
    const giorni = intero('prenotabileFinoGiorni', 1, 365, 'Da 1 a 365 giorni.')
    const annulla = intero('annullabileFinoMinuti', 0, 20160, 'Da 0 a 20160 minuti (due settimane).')
    setErrori(err)
    setEsito(null)
    if (Object.keys(err).length) return
    setInvio(true)
    try {
      await api.admin.salvaImpostazioni({
        ...iniziali,
        nome: v.nome.trim(),
        descrizione: v.descrizione.trim(),
        indirizzo: v.indirizzo.trim(),
        telefono: v.telefono.trim(),
        passoMinuti: passo,
        anticipoMinimoMinuti: anticipo,
        prenotabileFinoGiorni: giorni,
        annullabileFinoMinuti: annulla,
      })
      setEsito({ tipo: 'ok', testo: 'Impostazioni salvate.' })
    } catch (x) {
      if (x instanceof ErroreApi) {
        setEsito({ tipo: 'errore', testo: x.message })
        setErrori(x.campi ?? {})
      } else setEsito({ tipo: 'errore', testo: 'Salvataggio non riuscito.' })
    } finally {
      setInvio(false)
    }
  }

  return (
    <form onSubmit={salva} noValidate className="card space-y-4">
      <Input etichetta="Nome dell'attività" required {...campo('nome')} />
      <Area etichetta="Descrizione" {...campo('descrizione')} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input etichetta="Indirizzo" {...campo('indirizzo')} />
        <Input etichetta="Telefono" type="tel" {...campo('telefono')} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input etichetta="Passo degli orari (minuti)" type="number" inputMode="numeric" aiuto="Ogni quanti minuti si può iniziare un appuntamento." {...campo('passoMinuti')} />
        <Input etichetta="Anticipo minimo (minuti)" type="number" inputMode="numeric" aiuto="Quanto prima va prenotato, al minimo." {...campo('anticipoMinimoMinuti')} />
        <Input etichetta="Prenotabile fino a (giorni)" type="number" inputMode="numeric" aiuto="Quanto in avanti si può prenotare." {...campo('prenotabileFinoGiorni')} />
        <Input etichetta="Annullabile fino a (minuti prima)" type="number" inputMode="numeric" aiuto="1440 = un giorno prima." {...campo('annullabileFinoMinuti')} />
      </div>
      <p className="text-sm text-tenue">Fuso orario: {iniziali.fusoOrario}</p>
      {esito && <Avviso tipo={esito.tipo}>{esito.testo}</Avviso>}
      <button type="submit" className="btn btn-primario" disabled={invio}>
        {invio ? 'Salvo…' : 'Salva impostazioni'}
      </button>
    </form>
  )
}

function Backup() {
  const [esito, setEsito] = useState<{ tipo: 'ok' | 'errore'; testo: string } | null>(null)
  const [scarico, setScarico] = useState(false)
  const [file, setFile] = useState<{ nome: string; dati: unknown; riepilogo: string } | null>(null)
  const [sicuro, setSicuro] = useState(false)
  const [parola, setParola] = useState('')
  const [invio, setInvio] = useState(false)

  async function scarica() {
    setScarico(true)
    setEsito(null)
    try {
      scaricaJson(`backup-prenotazioni-${oggiRoma()}.json`, await api.admin.esporta())
      setEsito({ tipo: 'ok', testo: 'Backup scaricato. Conservalo in un posto sicuro: contiene dati dei clienti.' })
    } catch (x) {
      setEsito({ tipo: 'errore', testo: x instanceof ErroreApi ? x.message : 'Backup non riuscito.' })
    } finally {
      setScarico(false)
    }
  }

  async function scegli(f: File | undefined) {
    setFile(null)
    setSicuro(false)
    setParola('')
    setEsito(null)
    if (!f) return
    if (f.size > 10 * 1024 * 1024) return setEsito({ tipo: 'errore', testo: 'Il file supera i 10 MB.' })
    try {
      const dati = JSON.parse(await f.text()) as Record<string, unknown>
      if (!dati || typeof dati !== 'object' || typeof dati.versione !== 'number')
        throw new Error('formato')
      const conta = (k: string) => (Array.isArray(dati[k]) ? (dati[k] as unknown[]).length : 0)
      setFile({
        nome: f.name,
        dati,
        riepilogo: `${conta('prenotazioni')} prenotazioni, ${conta('servizi')} servizi, ${conta('operatori')} operatori, ${conta('utenti')} utenti`,
      })
    } catch {
      setEsito({ tipo: 'errore', testo: 'Questo non sembra un file di backup valido.' })
    }
  }

  async function ripristina() {
    if (!file) return
    setInvio(true)
    setEsito(null)
    try {
      await api.admin.ripristina(file.dati)
      setEsito({ tipo: 'ok', testo: 'Ripristino completato. Ricarica la pagina per vedere i dati aggiornati.' })
      setFile(null)
      setSicuro(false)
      setParola('')
    } catch (x) {
      setEsito({ tipo: 'errore', testo: x instanceof ErroreApi ? x.message : 'Ripristino non riuscito.' })
    } finally {
      setInvio(false)
    }
  }

  return (
    <section aria-labelledby="backup" className="space-y-4">
      <h2 id="backup" className="text-2xl font-semibold">
        Backup
      </h2>
      {esito && <Avviso tipo={esito.tipo}>{esito.testo}</Avviso>}
      <div className="card">
        <h3 className="mb-1 text-lg font-semibold">Scarica un backup</h3>
        <p className="mb-3 text-tenue">Un file con tutti i dati: impostazioni, utenti, operatori, servizi, chiusure e prenotazioni.</p>
        <button type="button" className="btn btn-secondario" disabled={scarico} onClick={scarica}>
          {scarico ? 'Preparo il file…' : 'Scarica backup'}
        </button>
      </div>
      <div className="card border-rosso/30">
        <h3 className="mb-1 text-lg font-semibold text-rosso">Ripristina da un backup</h3>
        <p className="mb-3 text-tenue">
          Attenzione: <strong>sostituisce tutti i dati attuali</strong> con quelli del file. Prima scarica un backup di quelli di adesso.
        </p>
        <label className="etichetta" htmlFor="file-backup">
          File di backup (.json)
        </label>
        <input
          id="file-backup"
          type="file"
          accept="application/json,.json"
          className="campo"
          onChange={(e) => void scegli(e.target.files?.[0])}
        />
        {file && (
          <div className="mt-4 space-y-3">
            <Avviso>
              <strong>{file.nome}</strong>: {file.riepilogo}.
            </Avviso>
            <Casella etichetta="Ho capito: i dati attuali verranno sostituiti" checked={sicuro} onChange={(e) => setSicuro(e.target.checked)} />
            {sicuro && (
              <Input
                etichetta="Per confermare scrivi RIPRISTINA"
                value={parola}
                onChange={(e) => setParola(e.target.value)}
                autoComplete="off"
              />
            )}
            <button
              type="button"
              className="btn btn-pericolo"
              disabled={!sicuro || parola !== 'RIPRISTINA' || invio}
              onClick={ripristina}
            >
              {invio ? 'Ripristino in corso…' : 'Ripristina'}
            </button>
          </div>
        )}
      </div>
    </section>
  )
}
