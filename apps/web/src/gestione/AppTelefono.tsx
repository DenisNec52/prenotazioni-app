import { useEffect, useState } from 'react'
import { ErroreApi, api } from '../api/client.ts'
import { Avviso } from '../componenti/ui.tsx'
import { attivaNotifiche, disattivaNotifiche, iPhone, installata, iscrizioneAttuale, pushPossibile } from '../lib/notifiche.ts'

// Definisce i possibili stati per il controllo delle notifiche: da 'controllo' (iniziale) a 'attive' (notifiche attivate).
type Stato = 'controllo' | 'installa' | 'non-supportato' | 'spente' | 'negate' | 'attive'

// Determina lo stato iniziale in base al dispositivo e alle impostazioni del browser.
function statoIniziale(): Stato {
  if (iPhone() && !installata()) return 'installa' // su iPhone le notifiche esistono solo nell'app installata
  if (!pushPossibile()) return 'non-supportato'
  if (Notification.permission === 'denied') return 'negate'
  return 'controllo'
}

/** Riquadro per la titolare: installare l'app sul telefono e ricevere un avviso a ogni prenotazione. */
export function AppTelefono() {
  const [stato, setStato] = useState<Stato>(statoIniziale)
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'errore'; testo: string } | null>(null)
  const [lavoro, setLavoro] = useState(false)

  useEffect(() => {
    if (stato !== 'controllo') return
    let vivo = true
    iscrizioneAttuale()
      .then((s) => vivo && setStato(s ? 'attive' : 'spente'))
      .catch(() => vivo && setStato('spente'))
    return () => {
      vivo = false
    }
  }, [stato])

  // Esegue un'operazione asincrona con un feedback visivo (caricamento, errore, successo).
  async function esegui(f: () => Promise<void>) {
    setLavoro(true)
    setMsg(null)
    try {
      await f()
    } catch (x) {
      setMsg({ tipo: 'errore', testo: x instanceof ErroreApi ? x.message : 'Non riuscito. Riprova tra poco.' })
    } finally {
      setLavoro(false)
    }
  }

  const attiva = () =>
    esegui(async () => {
      if ((await attivaNotifiche()) === 'negato') return setStato('negate')
      setStato('attive')
      await api.admin.provaNotifiche()
      setMsg({ tipo: 'ok', testo: 'Fatto! Ti ho mandato una notifica di prova.' })
    })
  const prova = () =>
    esegui(async () => {
      await api.admin.provaNotifiche()
      setMsg({ tipo: 'ok', testo: 'Notifica di prova inviata.' })
    })
  const spegni = () =>
    esegui(async () => {
      await disattivaNotifiche()
      setStato('spente')
      setMsg({ tipo: 'ok', testo: 'Notifiche spente su questo dispositivo.' })
    })

  if (stato === 'controllo') return null

  return (
    <section className="card" aria-labelledby="app-telefono">
      <h2 id="app-telefono" className="mb-2 text-xl font-semibold">
        {stato === 'attive' ? 'Notifiche attive' : 'App e notifiche sul telefono'}
      </h2>

      {stato === 'installa' && (
        <>
          <p className="mb-3 text-tenue">
            Installa la Gestione come app: si apre con un tocco e ti avvisa quando una cliente prenota o annulla.
          </p>
          <ol className="list-decimal space-y-1 pl-5">
            <li>Apri questa pagina con <strong>Safari</strong>.</li>
            <li>
              Tocca <strong>Condividi</strong> (il quadrato con la freccia in su).
            </li>
            <li>
              Scegli <strong>Aggiungi alla schermata Home</strong>, poi <strong>Aggiungi</strong>.
            </li>
            <li>Apri l'app «Gestione» dalla schermata Home, accedi e torna qui per attivare le notifiche.</li>
          </ol>
          <p className="mt-3 text-sm text-tenue">Serve iOS 16.4 o successivo.</p>
        </>
      )}

      {stato === 'non-supportato' && (
        <p className="text-tenue">Questo browser non riceve notifiche. Usa Safari su iPhone (con l'app installata) o Chrome.</p>
      )}

      {stato === 'negate' && (
        <p className="text-tenue">
          Le notifiche sono bloccate. Su iPhone: <strong>Impostazioni → Notifiche → Gestione</strong> e attiva «Consenti notifiche», poi
          ricarica questa pagina.
        </p>
      )}

      {stato === 'spente' && (
        <>
          <p className="mb-3 text-tenue">Ricevi un avviso su questo dispositivo quando una cliente prenota o annulla.</p>
          <button type="button" className="btn btn-primario" disabled={lavoro} onClick={attiva}>
            {lavoro ? 'Attivo…' : 'Attiva notifiche'}
          </button>
        </>
      )}

      {stato === 'attive' && (
        <>
          <p className="mb-3 text-tenue">Su questo dispositivo ti avviso quando una cliente prenota o annulla.</p>
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn btn-secondario btn-piccolo" disabled={lavoro} onClick={prova}>
              Manda una prova
            </button>
            <button type="button" className="btn btn-secondario btn-piccolo" disabled={lavoro} onClick={spegni}>
              Spegni su questo dispositivo
            </button>
          </div>
        </>
      )}

      {msg && (
        <div className="mt-3">
          <Avviso tipo={msg.tipo}>{msg.testo}</Avviso>
        </div>
      )}
    </section>
  )
}
