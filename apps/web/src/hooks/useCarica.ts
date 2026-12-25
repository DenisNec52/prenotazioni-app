import { useEffect, useRef, useState } from 'react'
import { ErroreApi } from '../api/client.ts'

export interface StatoCarica<T> {
  dati?: T
  errore?: string
  caricamento: boolean
  ricarica: () => void
}

/**
 * Carica dati asincroni. Si ricarica quando cambia una delle `chiavi` (confrontate come JSON).
 * Mentre ricarica tiene i dati precedenti (niente sfarfallio). Con `attivo=false` non fa nulla.
 */
export function useCarica<T>(fn: () => Promise<T>, chiavi: unknown[], attivo = true): StatoCarica<T> {
  const fnRef = useRef(fn)
  useEffect(() => {
    fnRef.current = fn
  })
  const [n, setN] = useState(0)
  // Ogni richiesta ha un id (chiavi + tentativo): «in caricamento» = l'esito salvato non è ancora quello dell'id corrente.
  const id = `${JSON.stringify(chiavi)}|${n}`
  const [esito, setEsito] = useState<{ id?: string; dati?: T; errore?: string }>({})

  useEffect(() => {
    if (!attivo) return
    let annullato = false
    fnRef.current().then(
      (dati) => {
        if (!annullato) setEsito({ id, dati })
      },
      (e: unknown) => {
        if (!annullato)
          setEsito((s) => ({
            id,
            dati: s.dati,
            errore: e instanceof ErroreApi ? e.message : 'Qualcosa è andato storto. Riprova.',
          }))
      },
    )
    return () => {
      annullato = true
    }
  }, [id, attivo])

  const finita = esito.id === id
  return {
    dati: esito.dati,
    errore: finita ? esito.errore : undefined,
    caricamento: attivo && !finita,
    ricarica: () => setN((x) => x + 1),
  }
}
