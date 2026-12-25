import type { Orari } from '../api/tipi.ts'
import { GIORNI } from '../lib/orari.ts'

/** Modifica le fasce orarie dei 7 giorni (nessuna fascia = chiuso). */
export function OrariEditor({ valore, onChange }: { valore: Orari; onChange: (o: Orari) => void }) {
  const cambiaGiorno = (i: number, fasce: { da: string; a: string }[]) =>
    onChange(valore.map((g, k) => (k === i ? { fasce } : g)))

  return (
    <div className="space-y-3">
      {valore.map((g, i) => (
        <fieldset key={i} className="rounded-md border border-sabbia p-3">
          <legend className="px-1 font-semibold">{GIORNI[i]}</legend>
          {g.fasce.length === 0 && <p className="text-tenue">Chiuso</p>}
          <ul className="space-y-2">
            {g.fasce.map((f, k) => (
              <li key={k} className="flex flex-wrap items-end gap-2">
                <label className="text-sm">
                  <span className="etichetta">Dalle</span>
                  <input
                    type="time"
                    className="campo"
                    value={f.da}
                    onChange={(e) => cambiaGiorno(i, g.fasce.map((x, j) => (j === k ? { ...x, da: e.target.value } : x)))}
                  />
                </label>
                <label className="text-sm">
                  <span className="etichetta">Alle</span>
                  <input
                    type="time"
                    className="campo"
                    value={f.a}
                    onChange={(e) => cambiaGiorno(i, g.fasce.map((x, j) => (j === k ? { ...x, a: e.target.value } : x)))}
                  />
                </label>
                <button
                  type="button"
                  className="btn btn-secondario btn-piccolo"
                  onClick={() => cambiaGiorno(i, g.fasce.filter((_, j) => j !== k))}
                >
                  Togli<span className="sr-only"> fascia {k + 1} di {GIORNI[i]}</span>
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="btn btn-secondario btn-piccolo mt-2"
            onClick={() =>
              cambiaGiorno(i, [...g.fasce, g.fasce.length ? { da: g.fasce[g.fasce.length - 1].a, a: '19:00' } : { da: '09:00', a: '13:00' }])
            }
          >
            + Aggiungi fascia<span className="sr-only"> a {GIORNI[i]}</span>
          </button>
        </fieldset>
      ))}
    </div>
  )
}
