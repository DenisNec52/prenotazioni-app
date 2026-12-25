import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { api, ErroreApi } from '../api/client.ts'
import { useAuth } from '../auth/contesto.ts'
import { Avviso, Input, Modale } from '../componenti/ui.tsx'
import { scaricaJson } from '../lib/file.ts'

export default function Profilo() {
  const { utente, imposta } = useAuth()
  const navigate = useNavigate()
  const [messaggio, setMessaggio] = useState<{ tipo: 'ok' | 'errore'; testo: string } | null>(null)
  const [esportando, setEsportando] = useState(false)
  const [eliminando, setEliminando] = useState(false)
  const [password, setPassword] = useState('')
  const [erroreElimina, setErroreElimina] = useState('')
  const [invio, setInvio] = useState(false)

  if (!utente) return null

  async function esporta() {
    setEsportando(true)
    setMessaggio(null)
    try {
      scaricaJson('i-miei-dati.json', await api.esportaMiei())
      setMessaggio({ tipo: 'ok', testo: 'File scaricato.' })
    } catch (x) {
      setMessaggio({ tipo: 'errore', testo: x instanceof ErroreApi ? x.message : 'Esportazione non riuscita.' })
    } finally {
      setEsportando(false)
    }
  }

  // Chiude la sessione su tutti i dispositivi, compreso il presente. Utile se si pensa che l'account sia stato compromesso.
  async function esciOvunque() {
    if (!window.confirm('Uscire da tutti i dispositivi, compreso questo?')) return
    setInvio(true)
    try {
      await api.esciOvunque()
      imposta(null)
      navigate('/accedi', { replace: true })
    } catch (x) {
      setMessaggio({ tipo: 'errore', testo: x instanceof ErroreApi ? x.message : 'Non riuscito. Riprova.' })
      setInvio(false)
    }
  }

  async function elimina(e: FormEvent) {
    e.preventDefault()
    if (!password) {
      setErroreElimina('Inserisci la password per confermare.')
      return
    }
    setInvio(true)
    setErroreElimina('')
    try {
      await api.eliminaAccount(password)
      sessionStorage.removeItem('prenotazioni.bozza')
      imposta(null)
      navigate('/', { replace: true })
    } catch (x) {
      setErroreElimina(x instanceof ErroreApi ? x.message : 'Eliminazione non riuscita.')
      setInvio(false)
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-3xl font-bold">Il mio profilo</h1>
      <section className="card" aria-labelledby="dati">
        <h2 id="dati" className="mb-3 text-xl font-semibold">
          I miei dati
        </h2>
        <dl className="space-y-2">
          <div>
            <dt className="text-sm text-tenue">Nome</dt>
            <dd className="font-semibold">{utente.nome}</dd>
          </div>
          <div>
            <dt className="text-sm text-tenue">Email</dt>
            <dd className="font-semibold">{utente.email}</dd>
          </div>
          <div>
            <dt className="text-sm text-tenue">Telefono</dt>
            <dd className="font-semibold">{utente.telefono || 'Non indicato'}</dd>
          </div>
        </dl>
      </section>

      <CambiaPassword />

      <section className="card" aria-labelledby="sessioni">
        <h2 id="sessioni" className="mb-1 text-xl font-semibold">
          Esci da tutti i dispositivi
        </h2>
        <p className="mb-3 text-tenue">
          Se hai usato il sito su un telefono o un computer non tuo, o pensi che qualcuno sia entrato nel tuo account.
        </p>
        <button type="button" className="btn btn-secondario" disabled={invio} onClick={esciOvunque}>
          Esci da tutti i dispositivi
        </button>
      </section>

      <section className="card" aria-labelledby="esporta">
        <h2 id="esporta" className="mb-1 text-xl font-semibold">
          Scarica i miei dati
        </h2>
        <p className="mb-3 text-tenue">Un file con il tuo profilo e tutte le tue prenotazioni.</p>
        {messaggio && (
          <div className="mb-3">
            <Avviso tipo={messaggio.tipo}>{messaggio.testo}</Avviso>
          </div>
        )}
        <button type="button" className="btn btn-secondario" disabled={esportando} onClick={esporta}>
          {esportando ? 'Preparo il file…' : 'Scarica i miei dati'}
        </button>
      </section>

      <section className="card border-rosso/30" aria-labelledby="elimina">
        <h2 id="elimina" className="mb-1 text-xl font-semibold text-rosso">
          Elimina il mio account
        </h2>
        <p className="mb-3 text-tenue">
          L'account viene chiuso e le prenotazioni future vengono annullate. Non si può tornare indietro.
        </p>
        <button type="button" className="btn btn-pericolo" onClick={() => setEliminando(true)}>
          Elimina account
        </button>
      </section>

      {eliminando && (
        <Modale titolo="Eliminare l'account?" onChiudi={() => setEliminando(false)}>
          <form onSubmit={elimina} className="space-y-4" noValidate>
            <p>Per confermare inserisci la tua password.</p>
            <Input
              etichetta="Password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              errore={erroreElimina}
              required
            />
            <div className="flex flex-wrap justify-end gap-3">
              <button type="button" className="btn btn-secondario" onClick={() => setEliminando(false)}>
                Annulla
              </button>
              <button type="submit" className="btn btn-pericolo" disabled={invio}>
                {invio ? 'Elimino…' : 'Elimina definitivamente'}
              </button>
            </div>
          </form>
        </Modale>
      )}
    </div>
  )
}

/** Cambio password: serve quella attuale. Gli altri dispositivi vengono fatti uscire, questo resta dentro. */
function CambiaPassword() {
  const [v, setV] = useState({ attuale: '', nuova: '', conferma: '' })
  const [errori, setErrori] = useState<Record<string, string>>({})
  const [esito, setEsito] = useState<{ tipo: 'ok' | 'errore'; testo: string } | null>(null)
  const [invio, setInvio] = useState(false)
  const campo = (k: keyof typeof v) => ({
    value: v[k],
    onChange: (e: { target: { value: string } }) => setV((s) => ({ ...s, [k]: e.target.value })),
    errore: errori[k],
  })

  // Controlla i campi nel browser (lunghezza, conferma uguale), poi chiede al server: è lui a verificare la password attuale.
  async function salva(e: FormEvent) {
    e.preventDefault()
    const err: Record<string, string> = {}
    if (!v.attuale) err.attuale = 'Inserisci la password attuale.'
    if (v.nuova.length < 8) err.nuova = 'Almeno 8 caratteri.'
    if (v.conferma !== v.nuova) err.conferma = 'Le due password non coincidono.'
    setErrori(err)
    setEsito(null)
    if (Object.keys(err).length) return
    setInvio(true)
    try {
      await api.cambiaPassword(v.attuale, v.nuova)
      setV({ attuale: '', nuova: '', conferma: '' })
      setEsito({ tipo: 'ok', testo: 'Password cambiata. Sugli altri dispositivi dovrai accedere di nuovo.' })
    } catch (x) {
      if (x instanceof ErroreApi) {
        setErrori(x.status === 403 ? { attuale: x.message } : (x.campi ?? {}))
        if (x.status !== 403 && !x.campi) setEsito({ tipo: 'errore', testo: x.message })
      } else setEsito({ tipo: 'errore', testo: 'Non riuscito. Riprova.' })
    } finally {
      setInvio(false)
    }
  }

  return (
    <section className="card" aria-labelledby="password">
      <h2 id="password" className="mb-3 text-xl font-semibold">
        Cambia password
      </h2>
      <form onSubmit={salva} noValidate className="space-y-4">
        <Input etichetta="Password attuale" type="password" autoComplete="current-password" {...campo('attuale')} />
        <Input
          etichetta="Nuova password"
          type="password"
          autoComplete="new-password"
          aiuto="Almeno 8 caratteri. Meglio una frase facile da ricordare per te, difficile per gli altri."
          {...campo('nuova')}
        />
        <Input etichetta="Ripeti la nuova password" type="password" autoComplete="new-password" {...campo('conferma')} />
        {esito && <Avviso tipo={esito.tipo}>{esito.testo}</Avviso>}
        <button type="submit" className="btn btn-primario" disabled={invio}>
          {invio ? 'Salvo…' : 'Cambia password'}
        </button>
      </form>
    </section>
  )
}
