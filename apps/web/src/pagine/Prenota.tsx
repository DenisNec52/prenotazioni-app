import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { api, ErroreApi } from '../api/client.ts'
import type { Prenotazione, ServizioPubblico } from '../api/tipi.ts'
import { useAuth } from '../auth/contesto.ts'
import { Calendario } from '../componenti/Calendario.tsx'
import { Area, Avviso, Caricamento, ErroreBox, Monogramma, PallinoColore, Vuoto } from '../componenti/ui.tsx'
import { useAttivita } from '../hooks/useAttivita.ts'
import { useCarica } from '../hooks/useCarica.ts'
import { aggiungiGiorni, meseDi, minutiDelGiorno, oggiRoma } from '../lib/date.ts'
import { eventoIcs, scaricaTesto } from '../lib/file.ts'
import { formatoDataLunga, formatoDataOra, formatoDurata, formatoOra, formatoPrezzo } from '../lib/formato.ts'

// Le scelte restano nel browser (solo per questa scheda) finché non si conferma:
// così, se serve accedere o registrarsi, si riprende dal riepilogo.
const CHIAVE = 'prenotazioni.bozza'

interface Bozza {
  servizio?: string
  /** Servizi aggiunti al principale. undefined = non ancora deciso, [] = nessuno. */
  extra?: string[]
  /** undefined = non ancora scelto, null = «chiunque», stringa = id operatore */
  operatore?: string | null
  data?: string
  inizio?: string
  note?: string
}

function leggiBozza(): Bozza {
  try {
    const b = JSON.parse(sessionStorage.getItem(CHIAVE) ?? '{}') as Bozza
    return b && typeof b === 'object' ? b : {}
  } catch {
    return {}
  }
}

type Passo = 'servizio' | 'operatore' | 'giorno' | 'orario' | 'riepilogo'
const PASSI: { id: Passo; nome: string }[] = [
  { id: 'servizio', nome: 'Servizio' },
  { id: 'operatore', nome: 'Con chi' },
  { id: 'giorno', nome: 'Giorno' },
  { id: 'orario', nome: 'Orario' },
  { id: 'riepilogo', nome: 'Conferma' },
]

function passoDi(b: Bozza): Passo {
  if (!b.servizio || b.extra === undefined) return 'servizio'
  if (b.operatore === undefined) return 'operatore'
  if (!b.data) return 'giorno'
  if (!b.inizio) return 'orario'
  return 'riepilogo'
}

/** Il servizio scelto con quelli aggiunti: nome unito, durata e prezzo sommati, solo chi sa fare tutto. */
export type Scelta = ServizioPubblico & { extra: string[] }

function unisci(principale: ServizioPubblico, aggiunti: ServizioPubblico[]): Scelta {
  const tutti = [principale, ...aggiunti]
  return {
    ...principale,
    nome: tutti.map((s) => s.nome).join(' + '),
    durataMinuti: tutti.reduce((t, s) => t + s.durataMinuti, 0),
    prezzoCent: tutti.reduce((t, s) => t + s.prezzoCent, 0),
    operatori: principale.operatori.filter((o) => aggiunti.every((s) => s.operatori.some((x) => x.id === o.id))),
    extra: aggiunti.map((s) => s.id),
  }
}

/** Gli altri servizi che almeno una persona può fare insieme a quello scelto. */
function compatibili(principale: ServizioPubblico, tutti: ServizioPubblico[]) {
  return tutti.filter((s) => s.id !== principale.id && s.operatori.some((o) => principale.operatori.some((p) => p.id === o.id)))
}

export default function Prenota() {
  const [params] = useSearchParams()
  const { utente, caricamento: caricaAuth } = useAuth()
  const att = useAttivita()
  const serv = useCarica(() => api.servizi(), [])
  const [bozza, setBozza] = useState<Bozza>(() => {
    const preselezione = params.get('servizio')
    return preselezione ? { servizio: preselezione } : leggiBozza()
  })
  const [fatta, setFatta] = useState<Prenotazione | null>(null)
  const [avviso, setAvviso] = useState('')

  useEffect(() => {
    sessionStorage.setItem(CHIAVE, JSON.stringify(bozza))
  }, [bozza])

  const principale = serv.dati?.find((s) => s.id === bozza.servizio)
  const aggiunti = (bozza.extra ?? []).map((id) => serv.dati?.find((s) => s.id === id))
  const servizio = principale && aggiunti.every(Boolean) ? unisci(principale, aggiunti as ServizioPubblico[]) : undefined
  const daAggiungere = principale && serv.dati ? compatibili(principale, serv.dati) : []

  // Se non c'è niente da aggiungere la domanda «vuoi aggiungere qualcosa?» si salta.
  const extraDeciso = bozza.extra ?? (principale && daAggiungere.length === 0 ? [] : undefined)

  // Se un servizio salvato non esiste più (o è stato disattivato), o nessuno sa più fare tutto insieme, si riparte.
  const orfano = !!serv.dati && !!bozza.servizio && (!servizio || servizio.operatori.length === 0)
  const passo: Passo = orfano ? 'servizio' : passoDi({ ...bozza, extra: extraDeciso })
  const indice = PASSI.findIndex((p) => p.id === passo)

  /** Torna a un passo precedente cancellando le scelte successive. */
  function tornaA(p: Passo) {
    setBozza((b) => {
      const n: Bozza = { servizio: b.servizio, extra: b.extra, operatore: b.operatore, data: b.data, inizio: b.inizio, note: b.note }
      if (p === 'servizio') return {}
      if (p === 'operatore') return { servizio: n.servizio, extra: n.extra }
      if (p === 'giorno') return { servizio: n.servizio, extra: n.extra, operatore: n.operatore }
      if (p === 'orario') return { servizio: n.servizio, extra: n.extra, operatore: n.operatore, data: n.data }
      return n
    })
  }

  if (fatta) return <Confermata p={fatta} nome={att.dati?.nome ?? ''} indirizzo={att.dati?.indirizzo ?? ''} />

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-4xl">Prenota</h1>
        <p className="text-sm text-tenue">
          Passo {indice + 1} di {PASSI.length}
        </p>
      </div>
      <ol className="mb-8 grid grid-cols-5 gap-1.5 sm:gap-3" aria-label="Passi della prenotazione">
        {PASSI.map((p, i) => {
          const barra = `mb-2 block h-1 rounded-full ${i <= indice ? 'bg-terra' : 'bg-sabbia'}`
          return (
            <li key={p.id} aria-current={i === indice ? 'step' : undefined} className="text-xs sm:text-sm">
              {i < indice ? (
                <button type="button" className="w-full text-left text-tenue hover:text-inchiostro hover:underline" onClick={() => tornaA(p.id)}>
                  <span className={barra} aria-hidden="true" />
                  {p.nome}
                  <span className="sr-only"> (fatto, modifica)</span>
                </button>
              ) : (
                <span className={i === indice ? 'font-semibold' : 'text-tenue'}>
                  <span className={barra} aria-hidden="true" />
                  {p.nome}
                </span>
              )}
            </li>
          )
        })}
      </ol>

      {servizio && passo !== 'riepilogo' && passo !== 'servizio' && (
        <p className="mb-6 border-l-2 border-terra pl-3 text-sm">
          <span className="font-semibold">{servizio.nome}</span>
          <span className="text-tenue">
            {' · '}
            {formatoDurata(servizio.durataMinuti)} · {formatoPrezzo(servizio.prezzoCent)}
            {bozza.operatore !== undefined &&
              ` · ${bozza.operatore === null ? 'con chiunque sia libero' : `con ${servizio.operatori.find((o) => o.id === bozza.operatore)?.nome ?? ''}`}`}
            {bozza.data && ` · ${formatoDataLunga(bozza.data)}`}
          </span>
        </p>
      )}

      {serv.caricamento && !serv.dati && <Caricamento avvisoLento />}
      {serv.errore && <ErroreBox messaggio={serv.errore} riprova={serv.ricarica} />}

      {serv.dati && serv.dati.length === 0 && (
        <Vuoto titolo="Nessun servizio prenotabile" testo="Al momento non ci sono servizi disponibili." />
      )}

      {principale && passo === 'servizio' && bozza.extra === undefined && daAggiungere.length > 0 && (
        <SceltaExtra
          principale={principale}
          opzioni={daAggiungere}
          onFatto={(extra) => setBozza((b) => ({ ...b, extra }))}
          onCambia={() => setBozza({})}
        />
      )}

      {serv.dati && serv.dati.length > 0 && passo === 'servizio' && (!principale || orfano) && (
        <section aria-labelledby="p-servizio">
          <h2 id="p-servizio" className="mb-4 text-2xl">
            Cosa vuoi prenotare?
          </h2>
          <ul className="grid gap-x-12 md:grid-cols-2">
            {serv.dati.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  className="group block w-full border-b border-sabbia py-4 text-left hover:border-terra"
                  onClick={() => setBozza({ servizio: s.id })}
                >
                  <span className="flex items-end">
                    <span className="font-titoli text-lg font-semibold group-hover:text-terra-scura">{s.nome}</span>
                    <span className="puntini" aria-hidden="true" />
                    <span className="shrink-0 font-semibold whitespace-nowrap tabular-nums">{formatoPrezzo(s.prezzoCent)}</span>
                  </span>
                  <span className="mt-1 flex justify-between gap-4 text-sm text-tenue">
                    <span>{s.descrizione}</span>
                    <span className="shrink-0">{formatoDurata(s.durataMinuti)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {servizio && passo === 'operatore' && (
        <section aria-labelledby="p-operatore">
          <h2 id="p-operatore" className="mb-4 text-2xl">
            Con chi?
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            <li>
              <button
                type="button"
                className="card w-full text-left hover:border-terra"
                onClick={() => setBozza((b) => ({ ...b, operatore: null }))}
              >
                <span className="font-titoli text-xl font-semibold">Chi è libero</span>
                <span className="block text-sm text-tenue">Più orari tra cui scegliere: ti affidiamo a chi ha tempo.</span>
              </button>
            </li>
            {servizio.operatori.map((o) => (
              <li key={o.id}>
                <button
                  type="button"
                  className="card flex w-full items-center gap-4 text-left hover:border-terra"
                  onClick={() => setBozza((b) => ({ ...b, operatore: o.id }))}
                >
                  <Monogramma nome={o.nome} colore={o.colore} />
                  <span className="font-titoli text-xl font-semibold">{o.nome}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {servizio && bozza.servizio && passo === 'giorno' && (
        <PassoGiorno
          servizio={servizio}
          operatore={bozza.operatore ?? null}
          prenotabileFinoGiorni={att.dati?.prenotabileFinoGiorni ?? 60}
          onScegli={(data) => setBozza((b) => ({ ...b, data, inizio: undefined }))}
        />
      )}

      {avviso && passo === 'orario' && <Avviso tipo="errore">{avviso}</Avviso>}
      {servizio && bozza.data && passo === 'orario' && (
        <PassoOrario
          servizio={servizio}
          operatore={bozza.operatore ?? null}
          data={bozza.data}
          onScegli={(inizio) => {
            setAvviso('')
            setBozza((b) => ({ ...b, inizio }))
          }}
        />
      )}

      {servizio && bozza.inizio && passo === 'riepilogo' && (
        <Riepilogo
          servizio={servizio}
          bozza={bozza}
          loggato={!!utente}
          verificaAccesso={caricaAuth}
          annullabileFinoMinuti={att.dati?.annullabileFinoMinuti}
          onNote={(note) => setBozza((b) => ({ ...b, note }))}
          onTornaA={tornaA}
          onConflitto={(m) => {
            setAvviso(m)
            tornaA('orario')
          }}
          onFatta={(p) => {
            sessionStorage.removeItem(CHIAVE)
            setFatta(p)
          }}
        />
      )}

      {passo !== 'servizio' && (
        <p className="mt-6">
          <button type="button" className="link" onClick={() => tornaA(PASSI[Math.max(0, indice - 1)].id)}>
            ← Indietro
          </button>
        </p>
      )}
    </div>
  )
}

function PassoGiorno({
  servizio,
  operatore,
  prenotabileFinoGiorni,
  onScegli,
}: {
  servizio: Scelta
  operatore: string | null
  prenotabileFinoGiorni: number
  onScegli: (data: string) => void
}) {
  const oggi = oggiRoma()
  const [mese, setMese] = useState(meseDi(oggi))
  const ultimoMese = meseDi(aggiungiGiorni(oggi, prenotabileFinoGiorni))
  const g = useCarica(() => api.giorni(servizio.id, mese, operatore, servizio.extra), [servizio.id, servizio.extra, mese, operatore])
  const liberi = useMemo(() => new Map((g.dati?.giorni ?? []).map((x) => [x.data, x.liberi])), [g.dati])

  return (
    <section aria-labelledby="p-giorno">
      <h2 id="p-giorno" className="mb-4 text-2xl">
        Quale giorno?
      </h2>
      {g.errore && <ErroreBox messaggio={g.errore} riprova={g.ricarica} />}
      <Calendario
        mese={mese}
        liberi={liberi}
        caricamento={g.caricamento}
        mesePrecedenteOk={mese > meseDi(oggi)}
        meseSuccessivoOk={mese < ultimoMese}
        onMese={setMese}
        onScegli={onScegli}
      />
      {g.caricamento && <Caricamento testo="Cerco i giorni liberi…" />}
      {g.dati && !g.caricamento && liberi.size === 0 && (
        <p className="mt-3 text-tenue">Nessun giorno libero in questo mese: prova con il successivo.</p>
      )}
    </section>
  )
}

function PassoOrario({
  servizio,
  operatore,
  data,
  onScegli,
}: {
  servizio: Scelta
  operatore: string | null
  data: string
  onScegli: (inizio: string) => void
}) {
  const d = useCarica(() => api.disponibilita(servizio.id, data, operatore, servizio.extra), [servizio.id, servizio.extra, data, operatore])
  return (
    <section aria-labelledby="p-orario">
      <h2 id="p-orario" className="mb-4 text-2xl">
        Che ora?
      </h2>
      {d.caricamento && !d.dati && <Caricamento testo="Cerco gli orari liberi…" />}
      {d.errore && <ErroreBox messaggio={d.errore} riprova={d.ricarica} />}
      {d.dati && d.dati.orari.length === 0 && (
        <Vuoto titolo="Nessun orario libero" testo="Questo giorno è ormai al completo: scegline un altro." />
      )}
      {d.dati &&
        d.dati.orari.length > 0 &&
        (
          [
            ['Mattina', d.dati.orari.filter((o) => minutiDelGiorno(o.inizio) < 13 * 60)],
            ['Pomeriggio', d.dati.orari.filter((o) => minutiDelGiorno(o.inizio) >= 13 * 60)],
          ] as const
        ).map(
          ([nome, orari]) =>
            orari.length > 0 && (
              <div key={nome} className="mb-6">
                <h3 className="mb-2 text-sm font-semibold text-tenue">{nome}</h3>
                <ul className="grid grid-cols-4 gap-2 sm:grid-cols-6 md:grid-cols-8">
                  {orari.map((o) => (
                    <li key={o.inizio}>
                      <button
                        type="button"
                        className="btn btn-secondario btn-piccolo w-full tabular-nums hover:border-terra"
                        onClick={() => onScegli(o.inizio)}
                      >
                        {formatoOra(o.inizio)}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ),
        )}
    </section>
  )
}

function Riepilogo({
  servizio,
  bozza,
  loggato,
  verificaAccesso,
  annullabileFinoMinuti,
  onNote,
  onTornaA,
  onConflitto,
  onFatta,
}: {
  servizio: Scelta
  bozza: Bozza
  loggato: boolean
  verificaAccesso: boolean
  annullabileFinoMinuti?: number
  onNote: (n: string) => void
  onTornaA: (p: Passo) => void
  onConflitto: (messaggio: string) => void
  onFatta: (p: Prenotazione) => void
}) {
  const [invio, setInvio] = useState(false)
  const [errore, setErrore] = useState('')
  const [erroreNote, setErroreNote] = useState('')
  const operatore = servizio.operatori.find((o) => o.id === bozza.operatore)
  const ritorno = encodeURIComponent('/prenota')

  async function conferma() {
    if ((bozza.note ?? '').length > 500) {
      setErroreNote('Le note possono avere al massimo 500 caratteri.')
      return
    }
    setErroreNote('')
    setErrore('')
    setInvio(true)
    try {
      const p = await api.creaPrenotazione({
        servizio: servizio.id,
        extra: servizio.extra.length ? servizio.extra : undefined,
        operatore: bozza.operatore ?? undefined,
        inizio: bozza.inizio!,
        note: bozza.note?.trim() || undefined,
      })
      onFatta(p)
    } catch (x) {
      const m = x instanceof ErroreApi ? x.message : 'Qualcosa è andato storto. Riprova.'
      // Orario preso nel frattempo: si torna alla scelta dell'orario, col messaggio.
      if (x instanceof ErroreApi && x.status === 409) onConflitto(m)
      else setErrore(m)
    } finally {
      setInvio(false)
    }
  }

  return (
    <section aria-labelledby="p-riepilogo" className="space-y-4">
      <h2 id="p-riepilogo" className="text-2xl">
        Controlla e conferma
      </h2>
      <dl className="card grid gap-x-6 gap-y-3 sm:grid-cols-2">
        <Riga titolo="Servizio" valore={servizio.nome} onModifica={() => onTornaA('servizio')} />
        <Riga
          titolo="Con"
          valore={operatore ? operatore.nome : 'Chi è libero (te lo diciamo alla conferma)'}
          onModifica={() => onTornaA('operatore')}
        />
        <Riga titolo="Giorno" valore={formatoDataLunga(bozza.inizio!)} onModifica={() => onTornaA('giorno')} />
        <Riga titolo="Ora" valore={formatoOra(bozza.inizio!)} onModifica={() => onTornaA('orario')} />
        <Riga titolo="Durata" valore={formatoDurata(servizio.durataMinuti)} />
        <Riga titolo="Prezzo" valore={formatoPrezzo(servizio.prezzoCent)} />
      </dl>
      <Area
        etichetta="Note (facoltative)"
        maxLength={500}
        value={bozza.note ?? ''}
        onChange={(e) => onNote(e.target.value)}
        errore={erroreNote}
        aiuto="Ad esempio: richieste particolari. Massimo 500 caratteri."
      />
      {annullabileFinoMinuti !== undefined && (
        <p className="text-sm text-tenue">
          Puoi annullare online fino a {formatoDurata(annullabileFinoMinuti)} prima dell'appuntamento.
        </p>
      )}
      {errore && <Avviso tipo="errore">{errore}</Avviso>}
      {verificaAccesso ? (
        <Caricamento />
      ) : loggato ? (
        <button type="button" className="btn btn-primario w-full px-6 py-3 text-lg sm:w-auto" disabled={invio} onClick={conferma}>
          {invio ? 'Conferma in corso…' : 'Conferma prenotazione'}
        </button>
      ) : (
        <div className="card border-terra/40 bg-terra-chiara">
          <p className="font-semibold">Per confermare serve un account.</p>
          <p className="text-tenue">Le tue scelte restano salvate: dopo l'accesso torni qui.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Link to={`/accedi?da=${ritorno}`} className="btn btn-primario">
              Accedi
            </Link>
            <Link to={`/registrati?da=${ritorno}`} className="btn btn-secondario">
              Registrati
            </Link>
          </div>
        </div>
      )}
    </section>
  )
}

/** Dopo il servizio principale: «Vuoi aggiungere qualcosa?» (un altro trattamento nello stesso appuntamento). */
function SceltaExtra({
  principale,
  opzioni,
  onFatto,
  onCambia,
}: {
  principale: ServizioPubblico
  opzioni: ServizioPubblico[]
  onFatto: (extra: string[]) => void
  onCambia: () => void
}) {
  const [scelti, setScelti] = useState<string[]>([])
  const aggiunti = scelti.map((id) => opzioni.find((s) => s.id === id)!).filter(Boolean)
  const totale = unisci(principale, aggiunti)
  // Si può aggiungere solo ciò che almeno una persona sa fare insieme a tutto il resto già scelto.
  const possibile = (s: ServizioPubblico) => totale.operatori.some((o) => s.operatori.some((x) => x.id === o.id))
  const cambia = (id: string, si: boolean) =>
    setScelti((v) => (si ? [...v, id] : v.filter((x) => x !== id)).slice(0, 4))

  return (
    <section aria-labelledby="p-extra" className="space-y-4">
      <p className="border-l-2 border-terra pl-3 text-sm">
        <span className="font-semibold">{principale.nome}</span>
        <span className="text-tenue">
          {' · '}
          {formatoDurata(principale.durataMinuti)} · {formatoPrezzo(principale.prezzoCent)} ·{' '}
        </span>
        <button type="button" className="link" onClick={onCambia}>
          cambia
        </button>
      </p>
      <h2 id="p-extra" className="text-2xl">
        Vuoi aggiungere qualcosa?
      </h2>
      <p className="text-tenue">Nello stesso appuntamento, uno dopo l'altro. Facoltativo.</p>
      <ul className="grid gap-x-12 md:grid-cols-2">
        {opzioni.map((s) => {
          const scelto = scelti.includes(s.id)
          const attivo = scelto || (possibile(s) && scelti.length < 4)
          return (
            <li key={s.id}>
              <label className={`flex cursor-pointer items-start gap-3 border-b border-sabbia py-3 ${attivo ? '' : 'opacity-50'}`}>
                <input
                  type="checkbox"
                  className="mt-1.5 size-4 shrink-0"
                  checked={scelto}
                  disabled={!attivo}
                  onChange={(e) => cambia(s.id, e.target.checked)}
                />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="font-titoli text-lg font-semibold">{s.nome}</span>
                    <span className="shrink-0 font-semibold whitespace-nowrap tabular-nums">+ {formatoPrezzo(s.prezzoCent)}</span>
                  </span>
                  <span className="flex justify-between gap-3 text-sm text-tenue">
                    <span>{attivo ? s.descrizione : 'Non si può fare insieme a quanto già scelto'}</span>
                    <span className="shrink-0">+ {formatoDurata(s.durataMinuti)}</span>
                  </span>
                </span>
              </label>
            </li>
          )
        })}
      </ul>
      <p className="card flex flex-wrap items-baseline justify-between gap-2" aria-live="polite">
        <span>
          <span className="text-tenue">In tutto: </span>
          <span className="font-semibold">{totale.nome}</span>
        </span>
        <span className="font-semibold tabular-nums">
          {formatoDurata(totale.durataMinuti)} · {formatoPrezzo(totale.prezzoCent)}
        </span>
      </p>
      <div className="flex flex-wrap gap-3">
        <button type="button" className="btn btn-primario px-6" onClick={() => onFatto(scelti)}>
          {scelti.length ? 'Continua' : 'Continua senza aggiungere'}
        </button>
      </div>
    </section>
  )
}

function Riga({ titolo, valore, onModifica }: { titolo: string; valore: string; onModifica?: () => void }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-sabbia/60 pb-2">
      <div>
        <dt className="text-sm text-tenue">{titolo}</dt>
        <dd className="font-semibold">{valore}</dd>
      </div>
      {onModifica && (
        <button type="button" className="link text-sm" onClick={onModifica}>
          Modifica<span className="sr-only"> {titolo.toLowerCase()}</span>
        </button>
      )}
    </div>
  )
}

function Confermata({ p, nome, indirizzo }: { p: Prenotazione; nome: string; indirizzo: string }) {
  return (
    <div className="mx-auto max-w-lg text-center">
      <div aria-hidden="true" className="mx-auto mb-4 flex size-16 items-center justify-center rounded-full bg-salvia-chiara text-3xl text-salvia">
        ✓
      </div>
      <h1 className="text-3xl font-bold">Prenotazione confermata</h1>
      <div className="card mt-6 text-left" role="status">
        <p className="text-lg font-semibold">{p.servizio.nome}</p>
        <p>{formatoDataOra(p.inizio)}</p>
        <p className="flex items-center gap-2 text-tenue">
          <PallinoColore colore={p.operatore.colore} /> con {p.operatore.nome}
        </p>
        <p className="mt-2 font-semibold">{formatoPrezzo(p.prezzoCent)}</p>
      </div>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          className="btn btn-secondario"
          onClick={() =>
            scaricaTesto(
              'appuntamento.ics',
              eventoIcs({ id: p.id, inizio: p.inizio, fine: p.fine, titolo: `${p.servizio.nome} da ${nome}`, luogo: indirizzo }),
              'text/calendar',
            )
          }
        >
          Aggiungi al calendario
        </button>
        <Link to="/mie-prenotazioni" className="btn btn-primario">
          Le mie prenotazioni
        </Link>
        <Link to="/" className="btn btn-secondario">
          Torna alla home
        </Link>
      </div>
    </div>
  )
}
