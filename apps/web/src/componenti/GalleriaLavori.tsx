import { useEffect, useRef, useState } from 'react'

export interface Foto {
  src: string
  alt: string
}

/**
 * Galleria dei lavori: striscia scorrevole (col dito o con le frecce) e, toccando una foto, la foto a schermo intero.
 * A schermo intero: frecce (anche da tastiera), scorrimento col dito, Esc o tocco sullo sfondo per chiudere.
 */
export function GalleriaLavori({ foto }: { foto: readonly Foto[] }) {
  const striscia = useRef<HTMLUListElement>(null)
  const dialogo = useRef<HTMLDialogElement>(null)
  const [indice, setIndice] = useState(0)
  const [bordi, setBordi] = useState({ inizio: true, fine: false })
  const inizioTocco = useRef<number | null>(null)
  const totale = foto.length
  const vai = (passo: number) => setIndice((i) => (i + passo + totale) % totale)

  // Le frecce della striscia si spengono quando si è già al primo o all'ultimo lavoro.
  useEffect(() => {
    const ul = striscia.current
    if (!ul) return
    const aggiorna = () =>
      setBordi({ inizio: ul.scrollLeft <= 4, fine: ul.scrollLeft + ul.clientWidth >= ul.scrollWidth - 4 })
    aggiorna()
    ul.addEventListener('scroll', aggiorna, { passive: true })
    window.addEventListener('resize', aggiorna)
    return () => {
      ul.removeEventListener('scroll', aggiorna)
      window.removeEventListener('resize', aggiorna)
    }
  }, [totale])

  // Scorre di una foto alla volta (larghezza di una scheda più lo spazio tra le schede).
  function scorri(verso: -1 | 1) {
    const ul = striscia.current
    const scheda = ul?.querySelector('li')
    if (!ul || !scheda) return
    const passo = scheda.getBoundingClientRect().width + parseFloat(getComputedStyle(ul).columnGap || '0')
    ul.scrollBy({ left: verso * passo, behavior: 'smooth' })
  }

  // Apri la foto selezionata: mostra il dialogo con l'immagine ingrandita.
  function apri(i: number) {
    setIndice(i)
    dialogo.current?.showModal()
  }

  if (totale === 0) return null
  const lavoro = foto[Math.min(indice, totale - 1)]!
  return (
    <>
      <div className="titolo-sezione mb-5 flex items-end justify-between gap-2 border-b border-inchiostro/80 pb-3">
        <div>
          <h2 id="titolo-lavori" className="text-3xl">
            Lavori
          </h2>
          <p className="mt-1 text-sm text-tenue">Tocca una foto per ingrandirla</p>
        </div>
        <div className="flex shrink-0 gap-2">
        <button type="button" className="lavori-scorri" onClick={() => scorri(-1)} disabled={bordi.inizio} aria-label="Lavori precedenti">
          ‹
        </button>
        <button type="button" className="lavori-scorri" onClick={() => scorri(1)} disabled={bordi.fine} aria-label="Altri lavori">
          ›
        </button>
        </div>
      </div>
      <ul ref={striscia} className="lavori" tabIndex={0} aria-label="Galleria dei lavori">
        {foto.map((l, i) => (
          <li key={l.src} className="lavoro">
            <button type="button" className="lavoro-apri" onClick={() => apri(i)} aria-label={`Ingrandisci: ${l.alt || `foto ${i + 1}`}`}>
              <img src={l.src} alt={l.alt} loading="lazy" decoding="async" />
            </button>
          </li>
        ))}
      </ul>

      <dialog
        ref={dialogo}
        className="lavori-grande"
        aria-label="Foto del lavoro"
        // Un tocco sullo sfondo (fuori dalla foto e dai pulsanti) chiude.
        onClick={(e) => e.target === e.currentTarget && dialogo.current?.close()}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') vai(1)
          if (e.key === 'ArrowLeft') vai(-1)
        }}
        onTouchStart={(e) => (inizioTocco.current = e.touches[0]?.clientX ?? null)}
        onTouchEnd={(e) => {
          const da = inizioTocco.current
          const a = e.changedTouches[0]?.clientX
          inizioTocco.current = null
          if (da === null || a === undefined || Math.abs(a - da) < 40) return
          vai(a < da ? 1 : -1)
        }}
      >
        <figure>
          <img src={lavoro.src} alt={lavoro.alt} />
          <figcaption>
            {lavoro.alt ? `${lavoro.alt} · ` : ''}
            {indice + 1} di {totale}
          </figcaption>
        </figure>
        <button type="button" className="lavori-chiudi" onClick={() => dialogo.current?.close()} aria-label="Chiudi">
          ✕
        </button>
        {totale > 1 && (
          <>
            <button type="button" className="lavori-freccia sinistra" onClick={() => vai(-1)} aria-label="Foto precedente">
              ‹
            </button>
            <button type="button" className="lavori-freccia destra" onClick={() => vai(1)} aria-label="Foto successiva">
              ›
            </button>
          </>
        )}
      </dialog>
    </>
  )
}
