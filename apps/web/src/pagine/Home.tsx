import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api/client.ts'
import type { AttivitaPubblica, ServizioPubblico } from '../api/tipi.ts'
import { DecoroBarbiere } from '../componenti/DecoroBarbiere.tsx'
import { DecoroSalone } from '../componenti/DecoroSalone.tsx'
import { Caricamento, ErroreBox, Monogramma, Vuoto } from '../componenti/ui.tsx'
import { GalleriaLavori } from '../componenti/GalleriaLavori.tsx'
import { useAttivita } from '../hooks/useAttivita.ts'
import { useCarica } from '../hooks/useCarica.ts'
import { giornoSettimana, minutiDelGiorno, oggiRoma } from '../lib/date.ts'
import { formatoDurata, formatoPrezzo } from '../lib/formato.ts'
import { descriviFasce, GIORNI, giorniDiApertura, statoApertura } from '../lib/orari.ts'

/** Le persone del salone, ricavate dal listino: per ognuna i servizi che fa. */
function squadra(servizi: ServizioPubblico[]) {
  const perId = new Map<string, { id: string; nome: string; colore: string; servizi: string[] }>()
  for (const s of servizi)
    for (const o of s.operatori) {
      const p = perId.get(o.id) ?? { ...o, servizi: [] }
      p.servizi.push(s.nome.toLowerCase())
      perId.set(o.id, p)
    }
  return [...perId.values()]
}

const mappa = (indirizzo: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(indirizzo)}`

export default function Home() {
  const att = useAttivita()
  const serv = useCarica(() => api.servizi(), [])
  const persone = useMemo(() => squadra(serv.dati ?? []), [serv.dati])
  const lavori = useCarica(() => api.lavori(), [])
  // Fotografati al caricamento della pagina: «adesso» non deve cambiare a ogni render.
  const [{ oggi, minuti }] = useState(() => ({ oggi: giornoSettimana(oggiRoma()), minuti: minutiDelGiorno(new Date()) }))

  if (att.caricamento && !att.dati) return <Caricamento avvisoLento />
  if (att.errore && !att.dati) return <ErroreBox messaggio={att.errore} riprova={att.ricarica} />
  if (!att.dati) return null
  const a = att.dati

  return (
    <div className="space-y-16 sm:space-y-24">
      <Apertura a={a} oggi={oggi} minuti={minuti} />

      {lavori.dati && lavori.dati.length > 0 && (
        <section aria-labelledby="titolo-lavori" className="rivela">
          <GalleriaLavori foto={lavori.dati} />
        </section>
      )}

      <section aria-labelledby="titolo-listino" id="listino" className="rivela">
        <div className="titolo-sezione mb-6 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="titolo-listino" className="text-3xl">
            Listino
          </h2>
          <p className="text-sm text-tenue">
            <span className="solo-tocco">Tocca</span>
            <span className="solo-mouse">Clicca</span> un servizio per prenotarlo
          </p>
        </div>
        {serv.caricamento && !serv.dati && <Caricamento />}
        {serv.errore && <ErroreBox messaggio={serv.errore} riprova={serv.ricarica} />}
        {serv.dati && serv.dati.length === 0 && (
          <Vuoto titolo="Il listino è in preparazione" testo="Chiamaci per un appuntamento." />
        )}
        {serv.dati && serv.dati.length > 0 && (
          <ul className="lista-listino grid gap-x-12 md:grid-cols-2">
            {serv.dati.map((s) => (
              <li key={s.id}>
                <Link
                  to={`/prenota?servizio=${encodeURIComponent(s.id)}`}
                  className="voce-listino group block"
                >
                  <span className="flex items-end">
                    <span className="font-titoli text-lg font-semibold group-hover:text-terra-scura">{s.nome}</span>
                    <span className="puntini" aria-hidden="true" />
                    <span className="voce-prezzo shrink-0 font-semibold whitespace-nowrap tabular-nums">{formatoPrezzo(s.prezzoCent)}</span>
                  </span>
                  <span className="mt-1 flex justify-between gap-4 text-sm text-tenue">
                    <span>{s.descrizione}</span>
                    <span className="shrink-0">{formatoDurata(s.durataMinuti)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {(a.sito.chiSiamo || persone.length > 0) && (
        <section aria-labelledby="titolo-chi" className="rivela grid gap-8 md:grid-cols-[1fr_2fr] md:gap-12">
          <div className="titolo-sezione">
            <p className="occhiello">Chi siamo</p>
            <h2 id="titolo-chi" className="mt-2 text-3xl">
              {a.nome}
            </h2>
          </div>
          <div>
            {a.sito.chiSiamo && (
              <p className="font-titoli text-xl leading-relaxed whitespace-pre-line sm:text-2xl">{a.sito.chiSiamo}</p>
            )}
            {persone.length > 0 && (
              <ul className={`grid gap-6 sm:grid-cols-2 ${a.sito.chiSiamo ? 'mt-10' : ''}`}>
                {persone.map((o) => (
                  <li key={o.id} className="flex items-start gap-4">
                    <Monogramma nome={o.nome} colore={o.colore} grande />
                    <div>
                      <p className="font-titoli text-xl font-semibold">{o.nome}</p>
                      <p className="text-sm text-tenue">
                        {o.servizi.join(', ').replace(/^./, (c) => c.toUpperCase())}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      <section aria-labelledby="titolo-orari" className="rivela grid gap-6 md:grid-cols-2 md:gap-12">
        <div className="scheda-info">
          <div className="titolo-sezione mb-4">
            <h2 id="titolo-orari" className="text-3xl">
              Orari
            </h2>
          </div>
          <dl>
            {a.orari.map((g, i) => (
              <div
                key={i}
                className={`flex justify-between gap-4 border-b border-sabbia py-2 ${i === oggi ? 'font-semibold text-terra-scura' : ''}`}
              >
                <dt>
                  {GIORNI[i]}
                  {i === oggi && <span className="sr-only"> (oggi)</span>}
                </dt>
                <dd className={`text-right ${i === oggi ? '' : 'text-tenue'}`}>
                  {descriviFasce(g.fasce)
                    .split(', ')
                    .map((f, j, tutte) => (
                      <span key={f} className="whitespace-nowrap">
                        {f}
                        {j < tutte.length - 1 ? ', ' : ''}
                      </span>
                    ))}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="scheda-info">
          <div className="titolo-sezione mb-4">
            <h2 className="text-3xl">Dove siamo</h2>
          </div>
          {a.indirizzo && (
            <p className="text-lg">
              {a.indirizzo}
              <br />
              <a className="link text-base" href={mappa(a.indirizzo)} target="_blank" rel="noopener noreferrer">
                Apri in Google Maps
              </a>
            </p>
          )}
          {a.telefono && (
            <p className="mt-4">
              <span className="text-tenue">Telefono </span>
              <a className="link" href={`tel:${a.telefono.replace(/\s/g, '')}`}>
                {a.telefono}
              </a>
            </p>
          )}
          {a.sito.instagram && (
            <p className="mt-1">
              <span className="text-tenue">Instagram </span>
              <a className="link" href={a.sito.instagram} target="_blank" rel="noopener noreferrer">
                {a.sito.instagram.replace(/^https:\/\/(www\.)?instagram\.com\//, '@').replace(/\/$/, '')}
              </a>
            </p>
          )}
          {a.sito.piePagina && <p className="mt-4 text-tenue">{a.sito.piePagina}</p>}
        </div>
      </section>
    </div>
  )
}

/** Prima schermata: frase principale, descrizione e lo stato «aperto/chiuso» di adesso. */
function Apertura({ a, oggi, minuti }: { a: AttivitaPubblica; oggi: number; minuti: number }) {
  const stato = statoApertura(a.orari, oggi, minuti)
  return (
    <section className="hero grid gap-10 pt-4 md:grid-cols-[3fr_2fr] md:items-end md:pt-10">
      {a.sito.tema === 'barbiere' ? <DecoroBarbiere /> : <DecoroSalone />}
      <div>
        <p className="occhiello">{giorniDiApertura(a.orari) || a.nome}</p>
        <h1 className="mt-4 text-4xl sm:text-6xl">{a.sito.slogan || a.nome}</h1>
        {a.descrizione && <p className="mt-5 max-w-xl text-lg text-tenue">{a.descrizione}</p>}
        <div className="mt-8 flex flex-wrap gap-3">
          <Link to="/prenota" className="btn btn-primario px-6">
            Prenota online
          </Link>
          <a href="#listino" className="btn btn-secondario px-6">
            Vedi il listino
          </a>
        </div>
      </div>
      <div className="hero-stato">
        <p className="flex items-center gap-2 font-semibold">
          <span
            aria-hidden="true"
            className={`size-2.5 rounded-full ${stato.aperto ? 'bg-salvia' : 'bg-tenue/60'}`}
          />
          {stato.testo}
        </p>
        <p className="mt-1 text-tenue">Oggi: {descriviFasce(a.orari[oggi]?.fasce ?? []).toLowerCase()}</p>
        {a.telefono && (
          <p className="mt-3">
            Preferisci telefonare?{' '}
            <a className="link" href={`tel:${a.telefono.replace(/\s/g, '')}`}>
              {a.telefono}
            </a>
          </p>
        )}
      </div>
    </section>
  )
}
