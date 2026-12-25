import { createContext, useContext } from 'react'
import type { Utente } from '../api/tipi.ts'

export interface ContestoAuth {
  utente: Utente | null
  /** true finché non sappiamo se c'è una sessione valida. */
  caricamento: boolean
  imposta: (u: Utente | null) => void
  esci: () => Promise<void>
}

export const Contesto = createContext<ContestoAuth | null>(null)

export function useAuth(): ContestoAuth {
  const c = useContext(Contesto)
  if (!c) throw new Error('useAuth va usato dentro AuthProvider')
  return c
}
