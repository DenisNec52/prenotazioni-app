import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../auth/contesto.ts'
import { useAttivita } from '../hooks/useAttivita.ts'
import { aggiornaThemeColor, TEMA_SALVATO } from '../lib/tema.ts'

const classeLink = ({ isActive }: { isActive: boolean }) =>
  `px-2 py-2 underline-offset-8 hover:underline ${isActive ? 'font-semibold text-terra-scura underline decoration-2' : ''}`

export function Layout() {
  const { utente, esci } = useAuth()
  const { dati: attivita } = useAttivita()
  const navigate = useNavigate()
  const posizione = useLocation()
  const [apertoPer, setApertoPer] = useState<string | null>(null)
  // Il menu si richiude da solo a ogni cambio di pagina.
  const aperto = apertoPer === posizione.key
  // Il tema scelto in Gestione → Sito vale per tutte le pagine; chiaro o scuro lo decide il dispositivo (index.css).
  const tema = attivita?.sito.tema
  useEffect(() => {
    if (!tema) return
    document.documentElement.dataset.tema = tema
    localStorage.setItem(TEMA_SALVATO, tema)
    aggiornaThemeColor()
  }, [tema])
  // Chiaro/scuro del dispositivo: il colore della barra del browser lo segue.
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    mq.addEventListener('change', aggiornaThemeColor)
    return () => mq.removeEventListener('change', aggiornaThemeColor)
  }, [])
  // Sito di prova: Google non deve indicizzarlo.
  const demo = !!attivita?.sito.demo
  useEffect(() => {
    if (!demo) return
    const meta = document.createElement('meta')
    meta.name = 'robots'
    meta.content = 'noindex, nofollow'
    document.head.appendChild(meta)
    return () => meta.remove()
  }, [demo])
  const nome = attivita?.nome
  useEffect(() => {
    if (nome) document.title = `${nome} · Prenota online`
  }, [nome])
  // Sul telefono il pulsante «Prenota» resta in basso, a portata di pollice (non serve dove si sta già prenotando).
  const barraPrenota = !/^\/(prenota|gestione|accedi|registrati)/.test(posizione.pathname)

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#contenuto"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-carta focus:px-4 focus:py-2"
      >
        Vai al contenuto
      </a>
      {demo && (
        <p role="note" className="bg-terra px-4 py-1.5 text-center text-xs font-semibold tracking-wide text-su-terra uppercase">
          Sito dimostrativo · le prenotazioni non sono reali
        </p>
      )}
      {attivita?.sito.avviso && (
        <p role="note" className="bg-inchiostro px-4 py-2 text-center text-sm font-medium text-crema">
          {attivita.sito.avviso}
        </p>
      )}
      <header className="sito-header">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-4">
          <Link to="/" className="font-titoli text-2xl font-semibold tracking-tight">
            {attivita?.nome ?? 'Prenotazioni'}
          </Link>
          <button
            type="button"
            className="btn btn-secondario btn-piccolo md:hidden"
            aria-expanded={aperto}
            aria-controls="menu-principale"
            onClick={() => setApertoPer(aperto ? null : posizione.key)}
          >
            {aperto ? 'Chiudi menu' : 'Menu'}
          </button>
          <nav
            id="menu-principale"
            aria-label="Principale"
            className={`${aperto ? 'flex' : 'hidden'} absolute inset-x-0 top-full z-20 flex-col gap-1 border-b border-sabbia bg-carta p-3 md:static md:flex md:flex-row md:items-center md:border-0 md:bg-transparent md:p-0`}
          >
            <NavLink to="/" end className={classeLink}>
              Home
            </NavLink>
            <NavLink to="/prenota" className={classeLink}>
              Prenota
            </NavLink>
            {utente && (
              <NavLink to="/mie-prenotazioni" className={classeLink}>
                Le mie prenotazioni
              </NavLink>
            )}
            {utente?.ruolo === 'titolare' && (
              <NavLink to="/gestione" className={classeLink}>
                Gestione
              </NavLink>
            )}
            {utente ? (
              <>
                <NavLink to="/profilo" className={classeLink}>
                  {utente.nome}
                </NavLink>
                <button
                  type="button"
                  className="btn btn-secondario btn-piccolo"
                  onClick={() => void esci().then(() => navigate('/'))}
                >
                  Esci
                </button>
              </>
            ) : (
              <>
                <NavLink to="/accedi" className={classeLink}>
                  Accedi
                </NavLink>
                <Link to="/registrati" className="btn btn-primario btn-piccolo">
                  Registrati
                </Link>
              </>
            )}
          </nav>
        </div>
        <div className="filo-salone" aria-hidden="true" />
        <div className="striscia-barbiere" aria-hidden="true" />
      </header>
      <main id="contenuto" className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:py-12">
        <Outlet />
      </main>
      {barraPrenota && (
        <div className={`barra-prenota ${posizione.pathname === '/' ? 'barra-prenota-home' : ''} fixed bottom-0 z-30 flex gap-2 md:hidden`}>
          <Link to="/prenota" className="btn btn-primario flex-1">
            Prenota online
          </Link>
          {attivita?.telefono && (
            <a href={`tel:${attivita.telefono.replace(/\s/g, '')}`} className="btn btn-secondario">
              Chiama
            </a>
          )}
        </div>
      )}
      <footer className={`mt-16 border-t border-sabbia ${barraPrenota ? 'pb-20 md:pb-0' : ''}`}>
        <div className="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-8 text-sm text-tenue sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="font-titoli text-lg font-semibold text-inchiostro">{attivita?.nome ?? 'Prenotazioni online'}</p>
            {attivita && (
              <p className="mt-1">{[attivita.indirizzo, attivita.telefono].filter(Boolean).join(' · ')}</p>
            )}
          </div>
          {utente?.ruolo !== 'titolare' && (
            <Link to="/accedi?da=/gestione" className="underline-offset-4 hover:underline">
              Area riservata
            </Link>
          )}
        </div>
      </footer>
    </div>
  )
}
