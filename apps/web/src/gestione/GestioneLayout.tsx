import { useEffect } from 'react'
import { NavLink, Outlet } from 'react-router'

const VOCI = [
  { a: '/gestione', nome: 'Riepilogo', fine: true },
  { a: '/gestione/sito', nome: 'Sito' },
  { a: '/gestione/agenda', nome: 'Agenda' },
  { a: '/gestione/prenotazioni', nome: 'Prenotazioni' },
  { a: '/gestione/servizi', nome: 'Servizi' },
  { a: '/gestione/operatori', nome: 'Operatori' },
  { a: '/gestione/orari', nome: 'Orari e chiusure' },
  { a: '/gestione/clienti', nome: 'Clienti' },
  { a: '/gestione/impostazioni', nome: 'Impostazioni e backup' },
]

/**
 * Nella Gestione il sito propone un'app a parte («Gestione», si apre su /gestione): così su iPhone
 * «Aggiungi alla schermata Home» da qui installa l'app del titolare e non quella per i clienti.
 */
function useAppGestione() {
  useEffect(() => {
    const esistente = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')
    const manifest = esistente ?? document.head.appendChild(Object.assign(document.createElement('link'), { rel: 'manifest' }))
    const titolo = document.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-title"]')
    const prima = { manifest: esistente?.href, titolo: titolo?.content }
    manifest.href = '/manifest-gestione.webmanifest'
    if (titolo) titolo.content = 'Gestione'
    return () => {
      if (prima.manifest) manifest.href = prima.manifest
      else manifest.remove()
      if (titolo && prima.titolo) titolo.content = prima.titolo
    }
  }, [])
}

export default function GestioneLayout() {
  useAppGestione()
  return (
    <div>
      <nav aria-label="Gestione" className="-mx-4 mb-6 overflow-x-auto px-4">
        <ul className="flex gap-2 pb-2">
          {VOCI.map((v) => (
            <li key={v.a} className="shrink-0">
              <NavLink
                to={v.a}
                end={v.fine}
                className={({ isActive }) =>
                  `btn btn-piccolo ${isActive ? 'btn-primario' : 'btn-secondario'}`
                }
              >
                {v.nome}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <Outlet />
    </div>
  )
}
