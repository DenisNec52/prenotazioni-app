import { TEMI, type Tema } from '../api/tipi.ts'

/** Ultimo tema visto: si applica subito all'apertura, prima che arrivino i dati dal server (niente lampo di colori). */
export const TEMA_SALVATO = 'prenotazioni.tema'

// Il tema salvato in questo browser se è ancora valido, altrimenti «terra».
export function temaIniziale(): Tema {
  const t = localStorage.getItem(TEMA_SALVATO)
  return TEMI.includes(t as Tema) ? (t as Tema) : 'terra'
}

/** Allinea il colore della barra del browser (meta theme-color) allo sfondo `--color-crema` del tema attivo. */
export function aggiornaThemeColor() {
  const colore = getComputedStyle(document.documentElement).getPropertyValue('--color-crema').trim()
  if (!colore) return
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (!meta) {
    meta = document.createElement('meta')
    meta.name = 'theme-color'
    document.head.appendChild(meta)
  }
  meta.content = colore
}
