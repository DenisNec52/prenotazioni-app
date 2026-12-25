import { useEffect, useRef } from 'react'
import { api } from '../api/client.ts'
import type { AttivitaPubblica } from '../api/tipi.ts'
import { useCarica } from './useCarica.ts'

/** Evento lanciato da Gestione → Sito dopo un salvataggio: chi mostra i dati li ricarica. */
export const ATTIVITA_AGGIORNATA = 'attivita-aggiornata'

/** Dati pubblici dell'attività (nome, orari, regole di prenotazione, testi del sito). */
export function useAttivita() {
  const stato = useCarica<AttivitaPubblica>(() => api.attivita(), [])
  // `ricarica` cambia a ogni render: il ref evita di riagganciare l'ascoltatore ogni volta.
  const ricarica = useRef(stato.ricarica)
  useEffect(() => {
    ricarica.current = stato.ricarica
  })
  useEffect(() => {
    const ascolta = () => ricarica.current()
    window.addEventListener(ATTIVITA_AGGIORNATA, ascolta)
    return () => window.removeEventListener(ATTIVITA_AGGIORNATA, ascolta)
  }, [])
  return stato
}
