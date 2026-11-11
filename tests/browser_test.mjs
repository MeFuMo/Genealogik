/**
 * Driver CDP mínimo: abre la app en Chrome headless, crea un workspace
 * desde el formulario de bienvenida y captura errores de consola.
 * Node >= 22 (fetch + WebSocket nativos). Sin dependencias.
 */
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const APP = process.env.APP_URL || 'http://127.0.0.1:8765/'
const profile = mkdtempSync(join(tmpdir(), 'cdp-prof-'))

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-first-run',
  `--remote-debugging-port=9333`, `--user-data-dir=${profile}`, 'about:blank',
], { stdio: 'ignore' })
process.on('exit', () => { try { chrome.kill() } catch {} ; try { rmSync(profile, { recursive: true, force: true }) } catch {} })

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function target() {
  for (let i = 0; i < 20; i++) {
    try {
      const list = await (await fetch('http://127.0.0.1:9333/json')).json()
      const page = list.find((t) => t.type === 'page')
      if (page) return page.webSocketDebuggerUrl
    } catch {}
    await sleep(300)
  }
  throw new Error('Chrome no abrió el puerto de depuración')
}

const ws = new WebSocket(await target())
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej })

let msgId = 0
const pending = new Map()
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data)
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) }
}
function send(method, params = {}) {
  return new Promise((res) => { const id = ++msgId; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })) })
}
async function evalJs(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })
  if (r.result?.exceptionDetails) throw new Error('JS: ' + JSON.stringify(r.result.exceptionDetails))
  return r.result?.result?.value
}

await send('Page.enable')
await send('Runtime.enable')
// recolector de errores temprano
await send('Page.addScriptToEvaluateOnNewDocument', {
  source: `window.__errs=[];window.addEventListener('error',e=>__errs.push('ERR: '+e.message));
           window.addEventListener('unhandledrejection',e=>__errs.push('REJECT: '+(e.reason&&e.reason.message||e.reason)));`,
})

await send('Page.navigate', { url: APP })
await sleep(2500)

console.log('--- estado inicial ---')
console.log('welcome visible:', await evalJs(`!!document.querySelector('.welcome-card')`))
console.log('errores cargando:', await evalJs(`JSON.stringify(window.__errs)`))

// rellenar input con v-model
await evalJs(`(() => {
  const el = document.querySelector('.welcome-card input');
  if (!el) return 'NO INPUT';
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
  set.call(el,'Prueba × Automática');
  el.dispatchEvent(new Event('input',{bubbles:true}));
  return 'OK';
})()`)

// clic en Crear árbol
await evalJs(`document.querySelector('.welcome-card button')?.click(); 'clicked'`)
await sleep(2000)

console.log('--- tras el clic ---')
console.log('welcome sigue visible:', await evalJs(`!!document.querySelector('.welcome-card')`))
console.log('workspaces listados:', await evalJs(`document.querySelectorAll('.bar select option').length`))

// doble clic en el centro del lienzo => nueva persona
await evalJs(`(() => {
  const pane = document.querySelector('.vue-flow__pane');
  if (!pane) return 'NO PANE';
  const r = pane.getBoundingClientRect();
  const opts = { clientX: r.x + r.width/2, clientY: r.y + r.height/2, bubbles: true };
  pane.dispatchEvent(new MouseEvent('dblclick', opts));
  return 'dblclicked';
})()`)
await sleep(1500)

console.log('--- tras doble clic ---')
console.log('nodos en canvas:', await evalJs(`document.querySelectorAll('.vue-flow__node').length`))
console.log('drawer abierto:', await evalJs(`!!document.querySelector('.drawer')`))
console.log('errores totales:', await evalJs(`JSON.stringify(window.__errs)`))
await sleep(1200) // espera al autosave (debounce 700ms)
console.log('estado servidor:', await (await fetch(APP + 'api/workspaces')).text())
const slug = (await (await fetch(APP + 'api/workspaces')).json())[0]?.slug
if (slug) {
  const g = await (await fetch(`${APP}api/workspaces/${slug}/graph`)).json()
  console.log('grafo persistido:', JSON.stringify(g.nodes.map((n) => ({ id: n.id, name: n.data.name }))))
}

ws.close()
chrome.kill()
