import {
  useEffect,
  useId,
  useRef,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'
import type { StatoPrenotazione } from '../api/tipi.ts'
import { nomeStato } from '../lib/formato.ts'

/** Dopo quanti ms di attesa compare l'avviso «sto svegliando il sito» (il server gratuito si addormenta). */
export const ATTESA_AVVISO_MS = 4000

/** Con `avvisoLento`, se l'attesa supera ~4 secondi spiega che il sito si sta svegliando. */
export function Caricamento({ testo = 'Caricamento…', avvisoLento = false }: { testo?: string; avvisoLento?: boolean }) {
  const [lento, setLento] = useState(false)
  useEffect(() => {
    if (!avvisoLento) return
    const t = setTimeout(() => setLento(true), ATTESA_AVVISO_MS)
    return () => clearTimeout(t)
  }, [avvisoLento])
  return (
    <div role="status" className="flex items-center gap-3 py-8 text-tenue">
      <span
        aria-hidden="true"
        className="size-5 shrink-0 animate-spin rounded-full border-2 border-sabbia border-t-terra"
      />
      <span>
        {testo}
        {lento && <span className="mt-1 block text-sm">Stiamo svegliando il sito, ci vuole al massimo un minuto…</span>}
      </span>
    </div>
  )
}

export function ErroreBox({ messaggio, riprova }: { messaggio: string; riprova?: () => void }) {
  return (
    <div role="alert" className="rounded-md border border-rosso/40 bg-rosso-chiaro p-4 text-rosso">
      <p className="font-semibold">{messaggio}</p>
      {riprova && (
        <button type="button" className="btn btn-secondario btn-piccolo mt-3" onClick={riprova}>
          Riprova
        </button>
      )}
    </div>
  )
}

export function Vuoto({ titolo, testo, azione }: { titolo: string; testo?: string; azione?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-sabbia bg-carta/60 p-8 text-center">
      <p className="font-titoli text-lg font-semibold">{titolo}</p>
      {testo && <p className="mt-1 text-tenue">{testo}</p>}
      {azione && <div className="mt-4">{azione}</div>}
    </div>
  )
}

export function Avviso({ tipo = 'info', children }: { tipo?: 'info' | 'ok' | 'errore'; children: ReactNode }) {
  const stile =
    tipo === 'ok'
      ? 'border-salvia/40 bg-salvia-chiara text-salvia'
      : tipo === 'errore'
        ? 'border-rosso/40 bg-rosso-chiaro text-rosso'
        : 'border-sabbia bg-ambra-chiara text-inchiostro'
  return (
    <div role={tipo === 'errore' ? 'alert' : 'status'} className={`rounded-md border p-3 text-sm font-medium ${stile}`}>
      {children}
    </div>
  )
}

interface CampoBase {
  etichetta: string
  errore?: string
  aiuto?: string
}

function Involucro({
  id,
  etichetta,
  errore,
  aiuto,
  children,
}: CampoBase & { id: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="etichetta">
        {etichetta}
      </label>
      {children}
      {aiuto && (
        <p id={`${id}-aiuto`} className="aiuto-campo">
          {aiuto}
        </p>
      )}
      {errore && (
        <p id={`${id}-errore`} className="errore-campo">
          {errore}
        </p>
      )}
    </div>
  )
}

const descritto = (id: string, errore?: string, aiuto?: string) =>
  [errore && `${id}-errore`, aiuto && `${id}-aiuto`].filter(Boolean).join(' ') || undefined

export function Input({ etichetta, errore, aiuto, className = '', ...rest }: CampoBase & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId()
  return (
    <Involucro id={id} etichetta={etichetta} errore={errore} aiuto={aiuto}>
      <input
        id={id}
        className={`campo ${className}`}
        aria-invalid={errore ? true : undefined}
        aria-describedby={descritto(id, errore, aiuto)}
        {...rest}
      />
    </Involucro>
  )
}

export function Area({ etichetta, errore, aiuto, ...rest }: CampoBase & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId()
  return (
    <Involucro id={id} etichetta={etichetta} errore={errore} aiuto={aiuto}>
      <textarea
        id={id}
        className="campo"
        rows={3}
        aria-invalid={errore ? true : undefined}
        aria-describedby={descritto(id, errore, aiuto)}
        {...rest}
      />
    </Involucro>
  )
}

export function Selezione({
  etichetta,
  errore,
  aiuto,
  children,
  ...rest
}: CampoBase & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId()
  return (
    <Involucro id={id} etichetta={etichetta} errore={errore} aiuto={aiuto}>
      <select
        id={id}
        className="campo"
        aria-invalid={errore ? true : undefined}
        aria-describedby={descritto(id, errore, aiuto)}
        {...rest}
      >
        {children}
      </select>
    </Involucro>
  )
}

export function Casella({ etichetta, ...rest }: { etichetta: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3">
      <input type="checkbox" className="size-5 accent-terra" {...rest} />
      <span>{etichetta}</span>
    </label>
  )
}

/** Finestra modale basata su <dialog>: focus intrappolato e tasto Esc gratis dal browser. */
export function Modale({
  titolo,
  onChiudi,
  children,
  largo = false,
}: {
  titolo: string
  onChiudi: () => void
  children: ReactNode
  largo?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const idTitolo = useId()
  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby={idTitolo}
      onClose={onChiudi}
      onClick={(e) => {
        if (e.target === ref.current) ref.current?.close()
      }}
      className={`m-auto max-h-[92dvh] w-[calc(100%-1.5rem)] overflow-y-auto rounded-lg border border-sabbia bg-carta p-0 text-inchiostro ${largo ? 'max-w-3xl' : 'max-w-lg'}`}
    >
      <div className="p-5">
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 id={idTitolo} className="text-xl font-semibold">
            {titolo}
          </h2>
          <button type="button" className="btn btn-secondario btn-piccolo" onClick={() => ref.current?.close()}>
            Chiudi
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function BarraPagine({
  pagina,
  perPagina,
  totale,
  onCambia,
}: {
  pagina: number
  perPagina: number
  totale: number
  onCambia: (p: number) => void
}) {
  const pagine = Math.max(1, Math.ceil(totale / perPagina))
  if (totale <= perPagina) return null
  return (
    <nav aria-label="Paginazione" className="mt-4 flex items-center justify-between gap-3">
      <button type="button" className="btn btn-secondario btn-piccolo" disabled={pagina <= 1} onClick={() => onCambia(pagina - 1)}>
        ← Precedente
      </button>
      <span className="text-sm text-tenue" aria-live="polite">
        Pagina {pagina} di {pagine} ({totale} in tutto)
      </span>
      <button type="button" className="btn btn-secondario btn-piccolo" disabled={pagina >= pagine} onClick={() => onCambia(pagina + 1)}>
        Successiva →
      </button>
    </nav>
  )
}

const ETICHETTE_STATO: Record<StatoPrenotazione, { stile: string }> = {
  confermata: { stile: 'bg-salvia-chiara text-salvia' },
  completata: { stile: 'bg-sabbia text-inchiostro' },
  annullata: { stile: 'bg-rosso-chiaro text-rosso' },
  assente: { stile: 'bg-ambra-chiara text-terra-scura' },
}

export function BadgeStato({ stato }: { stato: StatoPrenotazione }) {
  const e = ETICHETTE_STATO[stato]
  return <span className={`chip ${e.stile}`}>{nomeStato(stato)}</span>
}

export function PallinoColore({ colore }: { colore: string }) {
  return <span aria-hidden="true" className="inline-block size-3 shrink-0 rounded-full border border-black/20" style={{ background: colore }} />
}

/** Iniziale dell'operatore in un cerchio bordato del suo colore (quello dell'agenda). */
export function Monogramma({ nome, colore, grande = false }: { nome: string; colore: string; grande?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`monogramma inline-flex shrink-0 items-center justify-center rounded-full border-2 bg-carta font-titoli font-semibold ${grande ? 'size-14 text-2xl' : 'size-10 text-lg'}`}
      style={{ borderColor: colore }}
    >
      {nome.trim().charAt(0).toUpperCase()}
    </span>
  )
}
