import { lazy, Suspense } from 'react'
import { BrowserRouter, Link, Route, Routes } from 'react-router'
import { AuthProvider } from './auth/AuthProvider.tsx'
import { RichiedeAccesso, SoloTitolare } from './componenti/Guardie.tsx'
import { Layout } from './componenti/Layout.tsx'
import { Caricamento, Vuoto } from './componenti/ui.tsx'

// Ogni pagina è un pezzo di codice separato, scaricato solo quando serve.
const Home = lazy(() => import('./pagine/Home.tsx'))
const Prenota = lazy(() => import('./pagine/Prenota.tsx'))
const Accedi = lazy(() => import('./pagine/Accedi.tsx'))
const Registrati = lazy(() => import('./pagine/Registrati.tsx'))
const MiePrenotazioni = lazy(() => import('./pagine/MiePrenotazioni.tsx'))
const Profilo = lazy(() => import('./pagine/Profilo.tsx'))
const GestioneLayout = lazy(() => import('./gestione/GestioneLayout.tsx'))
const Riepilogo = lazy(() => import('./gestione/Riepilogo.tsx'))
const Agenda = lazy(() => import('./gestione/Agenda.tsx'))
const Prenotazioni = lazy(() => import('./gestione/Prenotazioni.tsx'))
const Servizi = lazy(() => import('./gestione/Servizi.tsx'))
const Operatori = lazy(() => import('./gestione/Operatori.tsx'))
const OrariChiusure = lazy(() => import('./gestione/OrariChiusure.tsx'))
const Clienti = lazy(() => import('./gestione/Clienti.tsx'))
const ImpostazioniBackup = lazy(() => import('./gestione/ImpostazioniBackup.tsx'))
// Pagina di amministrazione del sito: accessibile solo al titolare, gestisce il layout e il contenuto del sito.
const SitoAdmin = lazy(() => import('./gestione/Sito.tsx'))

function NonTrovata() {
  return (
    <Vuoto
      titolo="Pagina non trovata"
      testo="L'indirizzo che hai aperto non esiste."
      azione={
        <Link to="/" className="btn btn-primario">
          Torna alla home
        </Link>
      }
    />
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Suspense fallback={<Caricamento />}>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<Home />} />
              <Route path="prenota" element={<Prenota />} />
              <Route path="accedi" element={<Accedi />} />
              <Route path="registrati" element={<Registrati />} />
              <Route element={<RichiedeAccesso />}>
                <Route path="mie-prenotazioni" element={<MiePrenotazioni />} />
                <Route path="profilo" element={<Profilo />} />
              </Route>
              <Route path="gestione" element={<SoloTitolare />}>
                <Route element={<GestioneLayout />}>
                  <Route index element={<Riepilogo />} />
                  <Route path="agenda" element={<Agenda />} />
                  <Route path="prenotazioni" element={<Prenotazioni />} />
                  <Route path="servizi" element={<Servizi />} />
                  <Route path="operatori" element={<Operatori />} />
                  <Route path="orari" element={<OrariChiusure />} />
                  <Route path="clienti" element={<Clienti />} />
                  <Route path="impostazioni" element={<ImpostazioniBackup />} />
                  <Route path="sito" element={<SitoAdmin />} />
                </Route>
              </Route>
              <Route path="*" element={<NonTrovata />} />
            </Route>
          </Routes>
        </Suspense>
      </AuthProvider>
    </BrowserRouter>
  )
}
