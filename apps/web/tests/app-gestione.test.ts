import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const pubblico = new URL('../public/', import.meta.url)
const leggi = (f: string) => readFileSync(new URL(f, pubblico), 'utf8')
const esiste = (src: string) => existsSync(new URL(src.replace(/^\//, ''), pubblico))

// Il sito risponde con index.html a ogni indirizzo sconosciuto: un'icona mancante non darebbe nessun errore visibile.
describe("app «Gestione» e notifiche", () => {
  it('le icone usate dalle notifiche e dal manifest esistono', () => {
    const sw = [...leggi('sw.js').matchAll(/(?:icon|badge): '([^']+)'/g)].map((m) => m[1])
    const manifest = JSON.parse(leggi('manifest-gestione.webmanifest')) as { icons: { src: string; type: string }[] }
    const icone = [...sw, ...manifest.icons.map((i) => i.src)]
    expect(sw).toHaveLength(2)
    expect(icone.filter((i) => !esiste(i))).toEqual([])
    // iPhone e notifiche Android non leggono le icone SVG.
    expect(manifest.icons.some((i) => i.type === 'image/png')).toBe(true)
  })

  it('index.html ha l\'icona per la schermata Home e il file esiste', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
    const src = /<link rel="apple-touch-icon" href="([^"]+)"/.exec(html)?.[1]
    expect(src && esiste(src)).toBe(true)
  })

  it("le notifiche non portano il nome di un'altra attività", () => {
    expect(leggi('sw.js')).not.toMatch(/moon ?nails/i)
  })
})
