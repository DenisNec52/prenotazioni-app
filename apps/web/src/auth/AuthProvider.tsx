import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, impostaGestore401 } from '../api/client.ts'
import type { Utente } from '../api/tipi.ts'
import { Contesto } from './contesto.ts'

/** Tiene l'utente corrente (da GET /auth/io) e lo azzera se la sessione scade. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [utente, setUtente] = useState<Utente | null>(null)
  const [caricamento, setCaricamento] = useState(true)

  useEffect(() => {
    let annullato = false
    api.io().then(
      (u) => {
        if (!annullato) setUtente(u)
      },
      () => {
        if (!annullato) setUtente(null)
      },
    ).finally(() => {
      if (!annullato) setCaricamento(false)
    })
    impostaGestore401(() => setUtente(null))
    return () => {
      annullato = true
      impostaGestore401(null)
    }
  }, [])

  const esci = useCallback(async () => {
    try {
      await api.esci()
    } finally {
      setUtente(null)
      sessionStorage.removeItem('prenotazioni.bozza')
    }
  }, [])

  const valore = useMemo(() => ({ utente, caricamento, imposta: setUtente, esci }), [utente, caricamento, esci])
  return <Contesto value={valore}>{children}</Contesto>
}
