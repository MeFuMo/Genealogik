/**
 * Diagnóstico del cableado unión⇄cónyuges: crea dos personas, las une,
 * añade un hijo y captura estado del store + DOM + pantallazos.
 */
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const APP = 'http://127.0.0.1:8765/'
const profile = mkdtempSync(join(tmpdir(), 'cdp-prof-'))
const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-first-run',
  '--remote-debugging-port=9333', `--user-data-dir=${profile}`, '--window-size=1400,900', 'about:blank',
], { stdio: 'ignore' })
process.on('exit', () => { try { chrome.kill() } catch {}; try { rmSync(profile, { recursive: true, force: true }) } catch {} })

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
  throw new Error('sin puerto de depuración')
}

const ws = new WebSocket(await target())
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej })
let msgId = 0
const pending = new Map()
const consoleMsgs = []
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data)
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return }
  if (m.method === 'Runtime.consoleAPICalled') {
    const text = (m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ')
    consoleMsgs.push(`[${m.params.type}] ${text}`)
  }
}
function send(method, params = {}) {
  return new Promise((res) => { const id = ++msgId; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })) })
}
async function evalJs(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })
  if (r.result?.exceptionDetails) throw new Error('JS: ' + JSON.stringify(r.result.exceptionDetails))
  return r.result?.result?.value
}
async function shot(name) {
  const r = await send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(new URL(`./${name}`, import.meta.url), Buffer.from(r.result.data, 'base64'))
}

await send('Page.enable')
await send('Runtime.enable')
await send('Page.addScriptToEvaluateOnNewDocument', {
  source: `window.__errs=[];window.addEventListener('error',e=>__errs.push('ERR: '+e.message));
           window.addEventListener('unhandledrejection',e=>__errs.push('REJECT: '+(e.reason&&e.reason.message||e.reason)));`,
})
await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false })
await send('Page.navigate', { url: APP })
await sleep(2500)

// acceso al store Pinia desde fuera
await evalJs(`window.S = document.querySelector('#app').__vue_app__.config.globalProperties.$pinia._s.get('genealogy'); !!S`)

console.log('workspace:', await evalJs(`S.current`))
console.log('--- preparar dos personas ---')
console.log(await evalJs(`(() => {
  if (!S.current) return 'NO WORKSPACE';
  let a = S.nodes.find(n => n.type === 'person');
  if (!a) { S.addPerson({ x: 300, y: 300 }); a = S.nodes[S.nodes.length-1]; a.data.name='Persona A'; }
  S.addPerson({ x: 800, y: 300 });
  const b = S.nodes[S.nodes.length-1]; b.data.name='Persona B';
  return JSON.stringify({ a: a.id, b: b.id });
})()`))
await sleep(800)

console.log('--- unir como cónyuges ---')
console.log(await evalJs(`(() => {
  const ps = S.nodes.filter(n => n.type === 'person');
  S.connectSpouses(ps[0].id, ps[1].id);
  return JSON.stringify({
    nodos: S.nodes.length,
    aristas: S.edges.map(e => ({ src: e.source.slice(-4), sh: e.sourceHandle, tgt: e.target.slice(-4), th: e.targetHandle })),
  });
})()`))
await sleep(1000)

console.log('--- DOM: aristas visibles ---')
console.log(await evalJs(`JSON.stringify(S.edges.map(e => {
  const g = document.querySelector('.vue-flow__edge[id="' + e.id + '"]');
  return {
    id: e.id.slice(-6), sh: e.sourceHandle, th: e.targetHandle,
    enDOM: !!g,
    len: g ? Math.round(g.querySelector('path')?.getTotalLength?.() || -1) : -1,
  };
}))`))
await shot('shot_union.png')

console.log('--- añadir hijo ---')
console.log(await evalJs(`(() => {
  const u = S.nodes.find(n => n.type === 'union');
  if (!u) return 'NO UNION';
  S.addPerson({ x: 550, y: 620 });
  const kid = S.nodes[S.nodes.length-1]; kid.data.name='Hijo';
  S.addChild(u.id, kid.id);
  return 'ok, aristas=' + S.edges.length;
})()`))
await sleep(1000)

console.log('--- DOM final ---')
console.log(await evalJs(`JSON.stringify({
  nodosDOM: document.querySelectorAll('.vue-flow__node').length,
  aristasDOM: document.querySelectorAll('.vue-flow__edge').length,
  aristasEnStore: S.edges.length,
})`))
console.log(await evalJs(`JSON.stringify([...document.querySelectorAll('.vue-flow__node')].map(n => ({
  id: (n.id||'').slice(-6),
  handles: n.querySelectorAll('.vue-flow__handle').length,
  handleIds: [...n.querySelectorAll('.vue-flow__handle')].map(h => h.getAttribute('data-handleid') || h.dataset.handleid || '?'),
})))`, ))
console.log(await evalJs(`JSON.stringify([...document.querySelectorAll('.vue-flow__edge')].map(g => ({
  id: (g.id||'').slice(-6),
  len: Math.round(g.querySelector('path.vue-flow__edge-path, path')?.getTotalLength?.() || -1),
})))`))
await shot('shot_hijo.png')
console.log('errores:', await evalJs(`JSON.stringify(window.__errs)`))
console.log('consola del navegador:')
for (const m of consoleMsgs.filter((m) => /warn|error|edge|handle/i.test(m)).slice(0, 15)) console.log(' ', m.slice(0, 300))

ws.close()
chrome.kill()
