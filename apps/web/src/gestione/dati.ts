import { api, comeElenco } from '../api/client.ts'
import type { Chiusura, OperatoreAdmin, Prenotazione, ServizioAdmin } from '../api/tipi.ts'
import { useCarica } from '../hooks/useCarica.ts'

export const useOperatoriAdmin = () => useCarica<OperatoreAdmin[]>(async () => comeElenco(await api.admin.operatori()), [])
export const useServiziAdmin = () => useCarica<ServizioAdmin[]>(async () => comeElenco(await api.admin.servizi()), [])

export const idDi = (x: string | { id: string }) => (typeof x === 'string' ? x : x.id)

/** id dell'operatore di una chiusura, o null se riguarda tutta l'attività. */
export const operatoreChiusura = (c: Chiusura): string | null => (c.operatore ? idDi(c.operatore) : null)

/** Nome da mostrare per chi ha prenotato (cliente registrato o ospite). */
export function nomePersona(p: Prenotazione): string {
  return p.cliente?.nome ?? p.ospite?.nome ?? 'Ospite'
}
