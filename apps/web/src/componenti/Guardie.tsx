import { Link, Navigate, Outlet, useLocation } from 'react-router'
import { useAuth } from '../auth/contesto.ts'
import { Caricamento, Vuoto } from './ui.tsx'

/** Rotte per utenti con sessione: gli altri vanno ad Accedi e poi tornano qui. */
export function RichiedeAccesso() {
  const { utente, caricamento } = useAuth()
  const pos = useLocation()
  if (caricamento) return <Caricamento avvisoLento />
  if (!utente) return <Navigate to={`/accedi?da=${encodeURIComponent(pos.pathname + pos.search)}`} replace />
  return <Outlet />
}

/** Rotte solo per il titolare. L'autorizzazione vera è sul server: questa è solo cortesia. */
export function SoloTitolare() {
  const { utente, caricamento } = useAuth()
  const pos = useLocation()
  if (caricamento) return <Caricamento avvisoLento />
  if (!utente) return <Navigate to={`/accedi?da=${encodeURIComponent(pos.pathname + pos.search)}`} replace />
  if (utente.ruolo !== 'titolare')
    return (
      <Vuoto
        titolo="Area riservata"
        testo="Questa sezione è solo per il titolare dell'attività."
        azione={
          <Link to="/" className="btn btn-primario">
            Torna alla home
          </Link>
        }
      />
    )
  return <Outlet />
}
