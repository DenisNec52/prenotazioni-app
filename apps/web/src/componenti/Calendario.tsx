import { aggiungiMesi, giornoSettimana, giorniDelMese } from '../lib/date.ts'
import { formatoDataLunga } from '../lib/formato.ts'

const NOMI_GIORNI = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom']

interface Props {
  mese: string // YYYY-MM
  /** data → numero di orari liberi; i giorni assenti o a 0 non sono selezionabili */
  liberi: Map<string, number>
  selezionato?: string
  caricamento?: boolean
  mesePrecedenteOk: boolean
  meseSuccessivoOk: boolean
  onMese: (mese: string) => void
  onScegli: (data: string) => void
}

/** Calendario mensile (settimana da lunedì): i giorni con posti liberi sono pulsanti. */
export function Calendario({ mese, liberi, selezionato, caricamento, mesePrecedenteOk, meseSuccessivoOk, onMese, onScegli }: Props) {
  const primo = `${mese}-01`
  const vuoti = giornoSettimana(primo)
  const totale = giorniDelMese(mese)
  const titolo = new Intl.DateTimeFormat('it-IT', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${primo}T12:00:00Z`),
  )

  return (
    <div className="card max-w-xl" aria-busy={caricamento}>
      <div className="mb-3 flex items-center justify-between">
        <button
          type="button"
          className="btn btn-secondario btn-piccolo"
          disabled={!mesePrecedenteOk}
          onClick={() => onMese(aggiungiMesi(mese, -1))}
          aria-label="Mese precedente"
        >
          ←
        </button>
        <h3 className="text-lg font-semibold capitalize" aria-live="polite">
          {titolo}
        </h3>
        <button
          type="button"
          className="btn btn-secondario btn-piccolo"
          disabled={!meseSuccessivoOk}
          onClick={() => onMese(aggiungiMesi(mese, 1))}
          aria-label="Mese successivo"
        >
          →
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {NOMI_GIORNI.map((g) => (
          <div key={g} className="py-1 text-xs font-semibold text-tenue">
            {g}
          </div>
        ))}
        {Array.from({ length: vuoti }, (_, i) => (
          <div key={`v${i}`} />
        ))}
        {Array.from({ length: totale }, (_, i) => {
          const giorno = i + 1
          const data = `${mese}-${String(giorno).padStart(2, '0')}`
          const n = liberi.get(data) ?? 0
          const attivo = n > 0
          const scelto = data === selezionato
          return (
            <button
              key={data}
              type="button"
              disabled={!attivo}
              aria-pressed={scelto}
              aria-label={`${formatoDataLunga(data)}: ${attivo ? `${n} ${n === 1 ? 'orario libero' : 'orari liberi'}` : 'non disponibile'}`}
              onClick={() => onScegli(data)}
              className={`flex aspect-square min-h-11 flex-col items-center justify-center rounded-md border text-base font-semibold transition-colors ${
                scelto
                  ? 'border-terra bg-terra text-su-terra'
                  : attivo
                    ? 'border-salvia/40 bg-salvia-chiara text-inchiostro hover:border-salvia'
                    : 'border-transparent text-tenue/50'
              }`}
            >
              {giorno}
              {attivo && <span className="sr-only">disponibile</span>}
            </button>
          )
        })}
      </div>
      <p className="mt-3 text-sm text-tenue">I giorni evidenziati in verde hanno orari liberi.</p>
    </div>
  )
}
