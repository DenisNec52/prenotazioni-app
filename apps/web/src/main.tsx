import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { aggiornaThemeColor, temaIniziale } from './lib/tema.ts'
// Carattere dei titoli incluso nel sito: così è uguale su Windows, Mac e telefoni.
import '@fontsource-variable/newsreader/opsz.css'
import '@fontsource-variable/oswald'
import './index.css'

// Prima di disegnare la pagina: così non si vede per un attimo il tema sbagliato mentre arrivano i dati dal server.
document.documentElement.dataset.tema = temaIniziale()
// Colore della barra del browser sul telefono (meta theme-color) uguale allo sfondo del tema, già dal primo disegno.
aggiornaThemeColor()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
