// Foto di una pagina come su telefono o PC, chiaro o scuro (Edge headless + Chrome DevTools Protocol, nessuna dipendenza).
// Stampa anche gli elementi più larghi dello schermo (scorrimento laterale). Edge senza emulazione non scende sotto 492 px.
// Uso: node scripts/foto-pagina.mjs <url> <file.png> <larghezza> <light|dark> [altezza]
import { spawn } from 'node:child_process'
const [url, out, w, schema, h = '900'] = process.argv.slice(2)
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const porta = 9300 + Math.floor(Math.random() * 500)
const p = spawn(EDGE, ['--headless=new', '--disable-gpu', `--remote-debugging-port=${porta}`, `--user-data-dir=${process.env.TEMP}/edge-foto-${porta}`, 'about:blank'])
const attendi = (ms) => new Promise((r) => setTimeout(r, ms))
let target
for (let i = 0; i < 40 && !target; i++) {
  await attendi(250)
  try { target = (await (await fetch(`http://127.0.0.1:${porta}/json`)).json()).find((t) => t.type === 'page') } catch {}
}
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r))
let id = 0
const attese = new Map()
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && attese.has(m.id)) { attese.get(m.id)(m); attese.delete(m.id) } })
const cmd = (method, params = {}) => new Promise((r) => { const n = ++id; attese.set(n, r); ws.send(JSON.stringify({ id: n, method, params })) })
const mobile = Number(w) < 768
await cmd('Emulation.setDeviceMetricsOverride', { width: Number(w), height: Number(h), deviceScaleFactor: 1, mobile })
if (mobile) await cmd('Emulation.setTouchEmulationEnabled', { enabled: true })
await cmd('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: schema }] })
await cmd('Page.enable')
await cmd('Page.navigate', { url })
await attendi(3500)
const info = await cmd('Runtime.evaluate', { expression: 'JSON.stringify({w: innerWidth, sw: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight, larghi: [...document.querySelectorAll("body *")].filter(e => e.getBoundingClientRect().right > screen.width + 1).slice(0,8).map(e => e.tagName + "." + e.className.toString().slice(0,50) + ":" + Math.round(e.getBoundingClientRect().right))})', returnByValue: true })
console.log(info.result.result.value)
const { h: alto } = JSON.parse(info.result.result.value)
await cmd('Emulation.setDeviceMetricsOverride', { width: Number(w), height: Math.min(alto, 4000), deviceScaleFactor: 1, mobile })
await attendi(800)
const foto = await cmd('Page.captureScreenshot', { format: 'png' })
const { writeFileSync } = await import('node:fs')
writeFileSync(out, Buffer.from(foto.result.data, 'base64'))
ws.close(); p.kill()
process.exit(0)
