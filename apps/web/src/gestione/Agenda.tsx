import { useSearchParams } from 'react-router'
import { useMemo, useState } from 'react'
import { api } from '../api/client.ts'
import type { Chiusura, OperatoreAdmin, Prenotazione } from '../api/tipi.ts'
import { Casella, Caricamento, ErroreBox, Input, Selezione } from '../componenti/ui.tsx'
import { useAttivita } from '../hooks/useAttivita.ts'
import { useCarica } from '../hooks/useCarica.ts'
import { aggiungiGiorni, dataRoma, lunediDi, minutiDelGiorno, oggiRoma } from '../lib/date.ts'
import { formatoData, formatoDataLunga, formatoOra } from '../lib/formato.ts'
import { DettaglioPrenotazione } from './DettaglioPrenotazione.tsx'
import { nomePersona, operatoreChiusura, useOperatoriAdmin, useServiziAdmin } from './dati.ts'
import { NuovaPrenotazioneOspite } from './NuovaPrenotazioneOspite.tsx'

const PX_MINUTO = 1.1 // altezza in pixel di un minuto
const ALTEZZA_TESTATA = 52

interface Colonna {
  chiave: string
  titolo: string
  sotto?: string
  prenotazioni: Prenotazione[]
  chiusure: { da: number; a: number; motivo: string }[] // in minuti dalla mezzanotte
}

/** Parte della chiusura che cade nel giorno indicato, in minuti (null se non lo tocca). */
function ritaglia(c: Chiusura, giorno: string) {
  const dg = dataRoma(c.da)
  const ag = dataRoma(c.a)
  if (giorno < dg || giorno > ag) return null
  const da = giorno === dg ? minutiDelGiorno(c.da) : 0
  const a = giorno === ag ? minutiDelGiorno(c.a) : 24 * 60
  return a > da ? { da, a, motivo: c.motivo } : null
}

/** Dispone i blocchi sovrapposti uno accanto all'altro (corsie). */
function corsie(prenotazioni: Prenotazione[]) {
  const ordinate = [...prenotazioni].sort((a, b) => a.inizio.localeCompare(b.inizio))
  const fine: number[] = []
  const out = ordinate.map((p) => {
    const i = new Date(p.inizio).getTime()
    let c = fine.findIndex((f) => f <= i)
    if (c === -1) c = fine.length
    fine[c] = new Date(p.fine).getTime()
    return { p, corsia: c }
  })
  return { blocchi: out, totale: Math.max(1, fine.length) }
}

export default function Agenda() {
  const [vista, setVista] = useState<'giorno' | 'settimana'>('giorno')
  const [params] = useSearchParams()
  // Dal tocco su una notifica arriva ?giorno=AAAA-MM-GG: si apre direttamente quel giorno.
  const [giorno, setGiorno] = useState(() => {
    const g = params.get('giorno')
    return g && /^\d{4}-\d{2}-\d{2}$/.test(g) ? g : oggiRoma()
  })
  const [operatore, setOperatore] = useState('')
  const [annullate, setAnnullate] = useState(false)
  const [aperta, setAperta] = useState<Prenotazione | null>(null)
  const [nuova, setNuova] = useState(false)

  const att = useAttivita()
  const operatori = useOperatoriAdmin()
  const servizi = useServiziAdmin()

  const da = vista === 'giorno' ? giorno : lunediDi(giorno)
  const a = vista === 'giorno' ? giorno : aggiungiGiorni(da, 6)
  const agenda = useCarica(() => api.admin.agenda(da, a, operatore || undefined, annullate), [da, a, operatore, annullate])

  const prenotazioni = useMemo(
    () => (agenda.dati?.prenotazioni ?? []).filter((p) => annullate || p.stato !== 'annullata'),
    [agenda.dati, annullate],
  )

  // Fascia oraria visibile: orari dell'attività, allargata se ci sono prenotazioni fuori orario.
  const [inizioMin, fineMin] = useMemo(() => {
    let lo = 24 * 60
    let hi = 0
    for (const g of att.dati?.orari ?? [])
      for (const f of g.fasce) {
        lo = Math.min(lo, Number(f.da.slice(0, 2)) * 60)
        hi = Math.max(hi, Number(f.a.slice(0, 2)) * 60 + (f.a.slice(3) === '00' ? 0 : 60))
      }
    if (lo >= hi) [lo, hi] = [8 * 60, 20 * 60]
    for (const p of prenotazioni) {
      lo = Math.min(lo, Math.floor(minutiDelGiorno(p.inizio) / 60) * 60)
      const fm = minutiDelGiorno(p.fine)
      hi = Math.max(hi, dataRoma(p.fine) === dataRoma(p.inizio) ? Math.ceil(fm / 60) * 60 : 24 * 60)
    }
    return [lo, hi]
  }, [att.dati, prenotazioni])

  const colonne: Colonna[] = useMemo(() => {
    const chiusure = agenda.dati?.chiusure ?? []
    if (vista === 'giorno') {
      const elenco: OperatoreAdmin[] = (operatori.dati ?? []).filter(
        (o) => (o.attivo || prenotazioni.some((p) => p.operatore.id === o.id)) && (!operatore || o.id === operatore),
      )
      return elenco.map((o) => ({
        chiave: o.id,
        titolo: o.nome,
        prenotazioni: prenotazioni.filter((p) => p.operatore.id === o.id),
        chiusure: chiusure
          .filter((c) => [null, o.id].includes(operatoreChiusura(c)))
          .map((c) => ritaglia(c, giorno))
          .filter((x) => x !== null),
      }))
    }
    return Array.from({ length: 7 }, (_, i) => {
      const g = aggiungiGiorni(da, i)
      return {
        chiave: g,
        titolo: formatoData(g),
        sotto: g === oggiRoma() ? 'oggi' : undefined,
        prenotazioni: prenotazioni.filter((p) => dataRoma(p.inizio) === g),
        chiusure: chiusure
          .filter((c) => operatoreChiusura(c) === null || operatoreChiusura(c) === operatore)
          .map((c) => ritaglia(c, g))
          .filter((x) => x !== null),
      }
    })
  }, [vista, agenda.dati, operatori.dati, prenotazioni, operatore, giorno, da])

  const passo = vista === 'giorno' ? 1 : 7
  const titolo =
    vista === 'giorno' ? formatoDataLunga(giorno) : `${formatoData(da)} – ${formatoData(a)}`
  const caricando = agenda.caricamento || operatori.caricamento || att.caricamento
  const errore = agenda.errore ?? operatori.errore ?? att.errore

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">Agenda</h1>
        <button type="button" className="btn btn-primario" onClick={() => setNuova(true)} disabled={!servizi.dati || !operatori.dati}>
          + Nuova prenotazione
        </button>
      </div>

      <div className="card mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
        <div role="group" aria-label="Vista" className="flex gap-2">
          {(['giorno', 'settimana'] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={vista === v}
              className={`btn btn-piccolo flex-1 ${vista === v ? 'btn-primario' : 'btn-secondario'}`}
              onClick={() => setVista(v)}
            >
              {v === 'giorno' ? 'Giorno' : 'Settimana'}
            </button>
          ))}
        </div>
        <div className="flex items-end gap-2">
          <button type="button" className="btn btn-secondario btn-piccolo" aria-label="Precedente" onClick={() => setGiorno(aggiungiGiorni(giorno, -passo))}>
            ←
          </button>
          <button type="button" className="btn btn-secondario btn-piccolo" onClick={() => setGiorno(oggiRoma())}>
            Oggi
          </button>
          <button type="button" className="btn btn-secondario btn-piccolo" aria-label="Successivo" onClick={() => setGiorno(aggiungiGiorni(giorno, passo))}>
            →
          </button>
        </div>
        <Input etichetta="Vai al giorno" type="date" value={giorno} onChange={(e) => e.target.value && setGiorno(e.target.value)} />
        <Selezione etichetta="Operatore" value={operatore} onChange={(e) => setOperatore(e.target.value)}>
          <option value="">Tutti</option>
          {(operatori.dati ?? []).map((o) => (
            <option key={o.id} value={o.id}>
              {o.nome}
            </option>
          ))}
        </Selezione>
      </div>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold capitalize" aria-live="polite">
          {titolo}
        </h2>
        <Casella etichetta="Mostra annullate" checked={annullate} onChange={(e) => setAnnullate(e.target.checked)} />
      </div>

      {errore && <ErroreBox messaggio={errore} riprova={() => { agenda.ricarica(); operatori.ricarica(); att.ricarica() }} />}
      {caricando && !agenda.dati && !errore && <Caricamento />}
      {agenda.dati && operatori.dati && att.dati && (
        <>
          {colonne.length === 0 ? (
            <p className="text-tenue">Nessun operatore da mostrare.</p>
          ) : (
            <Griglia colonne={colonne} inizioMin={inizioMin} fineMin={fineMin} onApri={setAperta} occupato={caricando} />
          )}
          {prenotazioni.length === 0 && <p className="mt-3 text-tenue">Nessuna prenotazione in questo periodo.</p>}
        </>
      )}

      {aperta && <DettaglioPrenotazione p={aperta} onChiudi={() => setAperta(null)} onCambiata={agenda.ricarica} />}
      {nuova && servizi.dati && operatori.dati && (
        <NuovaPrenotazioneOspite
          servizi={servizi.dati}
          operatori={operatori.dati}
          dataIniziale={giorno}
          onChiudi={() => setNuova(false)}
          onCreata={agenda.ricarica}
        />
      )}
    </div>
  )
}

function Griglia({
  colonne,
  inizioMin,
  fineMin,
  onApri,
  occupato,
}: {
  colonne: Colonna[]
  inizioMin: number
  fineMin: number
  onApri: (p: Prenotazione) => void
  occupato: boolean
}) {
  const altezza = (fineMin - inizioMin) * PX_MINUTO
  const ore = Array.from({ length: (fineMin - inizioMin) / 60 }, (_, i) => inizioMin / 60 + i)
  const linee = {
    backgroundImage: 'linear-gradient(to bottom, var(--color-sabbia) 1px, transparent 1px)',
    backgroundSize: `100% ${60 * PX_MINUTO}px`,
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-sabbia bg-carta" aria-busy={occupato}>
      <div className="flex" style={{ minWidth: 56 + colonne.length * 150 }}>
        <div className="w-14 shrink-0" aria-hidden="true">
          <div style={{ height: ALTEZZA_TESTATA }} />
          <div className="relative" style={{ height: altezza }}>
            {ore.map((o) => (
              <span
                key={o}
                className={`absolute right-2 text-xs text-tenue ${o === inizioMin / 60 ? "" : "-translate-y-1/2"}`}
                style={{ top: (o * 60 - inizioMin) * PX_MINUTO }}
              >
                {String(o).padStart(2, '0')}:00
              </span>
            ))}
          </div>
        </div>
        {colonne.map((c) => {
          const { blocchi, totale } = corsie(c.prenotazioni)
          return (
            <div key={c.chiave} className="min-w-[150px] flex-1 border-l border-sabbia">
              <div className="flex flex-col justify-center px-2 text-center" style={{ height: ALTEZZA_TESTATA }}>
                <span className="truncate font-semibold capitalize">{c.titolo}</span>
                {c.sotto && <span className="text-xs font-semibold text-terra-scura">{c.sotto}</span>}
              </div>
              <div className="relative border-t border-sabbia" style={{ height: altezza, ...linee }}>
                {c.chiusure.map((x, i) => {
                  const top = Math.max(x.da, inizioMin)
                  const bot = Math.min(x.a, fineMin)
                  if (bot <= top) return null
                  return (
                    <div
                      key={i}
                      title={x.motivo ? `Chiuso: ${x.motivo}` : 'Chiuso'}
                      className="absolute inset-x-0 flex items-start bg-sabbia/70 p-1 text-xs font-semibold text-tenue"
                      style={{ top: (top - inizioMin) * PX_MINUTO, height: (bot - top) * PX_MINUTO }}
                    >
                      Chiuso{x.motivo ? `: ${x.motivo}` : ''}
                    </div>
                  )
                })}
                {blocchi.map(({ p, corsia }) => {
                  const top = (minutiDelGiorno(p.inizio) - inizioMin) * PX_MINUTO
                  const durata = Math.max(15, (new Date(p.fine).getTime() - new Date(p.inizio).getTime()) / 60000)
                  const annullata = p.stato === 'annullata'
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onApri(p)}
                      aria-label={`${formatoOra(p.inizio)} ${nomePersona(p)}, ${p.servizio.nome}, ${p.operatore.nome}, ${p.stato}`}
                      className={`absolute overflow-hidden rounded-lg border border-sabbia p-1 text-left text-xs leading-tight shadow-sm hover:z-10 hover:shadow-md ${annullata ? 'line-through opacity-50' : ''}`}
                      style={{
                        top,
                        height: durata * PX_MINUTO - 2,
                        left: `calc(${(corsia / totale) * 100}% + 2px)`,
                        width: `calc(${100 / totale}% - 4px)`,
                        borderLeft: `5px solid ${p.operatore.colore}`,
                        background: `color-mix(in srgb, ${p.operatore.colore} 22%, var(--color-carta))`,
                      }}
                    >
                      <span className="block font-bold">
                        {formatoOra(p.inizio)} {nomePersona(p)}
                      </span>
                      <span className="block truncate">{p.servizio.nome}</span>
                      {p.stato !== 'confermata' && !annullata && <span className="block font-semibold capitalize">{p.stato}</span>}
                    </button>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
