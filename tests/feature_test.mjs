/**
 * Verifica las novedades: fechas parciales + oficio, unión monoparental,
 * subcarpetas en medios y selección múltiple estilo ComfyUI (ratón REAL vía CDP).
 */
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const APP = 'http://127.0.0.1:8765/'
const profile = mkdtempSync(join(tmpdir(), 'cdp-prof-'))
const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-first-run',
  '--remote-debugging-port=9334', `--user-data-dir=${profile}`, '--window-size=1400,900', 'about:blank',
], { stdio: 'ignore' })
process.on('exit', () => { try { chrome.kill() } catch {}; try { rmSync(profile, { recursive: true, force: true }) } catch {} })

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function target() {
  for (let i = 0; i < 20; i++) {
    try {
      const list = await (await fetch('http://127.0.0.1:9334/json')).json()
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
  const exc = r.exceptionDetails || r.result?.exceptionDetails
  if (exc) throw new Error('JS: ' + JSON.stringify(exc).slice(0, 400))
  return r.result?.result?.value
}
async function mouse(x, y, type, extra = {}) {
  await send('Input.dispatchMouseEvent', {
    type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1, ...extra,
  })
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

await evalJs(`window.S = document.querySelector('#app').__vue_app__.config.globalProperties.$pinia._s.get('genealogy'); !!S`)
console.log('--- workspace de prueba ---')
console.log(await evalJs(`(async () => { await S.createWorkspace('Test Feature'); return S.current })()`))
await sleep(600)

console.log('--- unión normal (regresión) ---')
console.log(await evalJs(`(() => {
  S.addPerson({ x: 300, y: 300 }); const a = S.nodes[S.nodes.length-1]; a.data.name='A';
  S.addPerson({ x: 800, y: 300 }); const b = S.nodes[S.nodes.length-1]; b.data.name='B';
  S.connectSpouses(a.id, b.id);
  const u = S.nodes.find(n => n.type === 'union');
  S.setUnionDate(u.id, '12-03-1901');
  return JSON.stringify({ kind: u.data.kind, fecha: u.data.date });
})()`))
await sleep(1000)
console.log(await evalJs(`JSON.stringify({ udateDOM: document.querySelector('.unode .udate')?.textContent ?? null,
  tamUnode: (() => { const u = document.querySelector('.unode'); return u ? u.offsetWidth : -1 })() })`))

console.log('--- oficio + fecha parcial (teclado real en el drawer) ---')
await evalJs(`S.nodes[0].data.oficio = 'Labrador'; S.drawerPersonId = S.nodes[0].id; 'ok'`)
await sleep(400)
console.log(await evalJs(`JSON.stringify({
  oficioDOM: document.querySelector('.pcard .oficio')?.textContent ?? null,
  inputOficio: [...document.querySelectorAll('.drawer input')].some((i) => i.value === 'Labrador'),
})`))
// teclear 12/03/1901 en Nacimiento: el componente salta solo entre segmentos
async function teclear(texto) {
  for (const ch of texto) {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ch, text: ch, unmodifiedText: ch })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch })
    await sleep(40)
  }
}
await evalJs(`document.querySelectorAll('.drawer .fparcial')[0].querySelector('input').focus(); 'ok'`)
await teclear('12031901')
await sleep(300)
console.log(await evalJs(`JSON.stringify({
  nacimiento: S.nodes[0].data.birth.date,
  spanDOM: document.querySelector('.pcard .dates')?.textContent.trim() ?? null,
})`))
// día sin mes = inválido (borde rojo), y al completarlo emite canónico
await evalJs(`S.nodes[0].data.birth.date = ''; 'ok'`)
await sleep(200)
await evalJs(`document.querySelectorAll('.drawer .fparcial')[0].querySelector('input').focus(); 'ok'`)
await teclear('05')
await sleep(250)
console.log(await evalJs(`JSON.stringify({
  malDiaSinMes: !!document.querySelector('.drawer .fparcial.bad'),
  sinEmitir: S.nodes[0].data.birth.date,
})`))
// foco al segmento mm y terminamos (el año se rellena solo tras el mes)
await evalJs(`document.querySelectorAll('.drawer .fparcial')[0].querySelectorAll('input')[1].focus(); 'ok'`)
await teclear('03')
await sleep(150)
await teclear('1876')
await sleep(250)
console.log(await evalJs(`JSON.stringify({ completo: S.nodes[0].data.birth.date, mal: !!document.querySelector('.drawer .fparcial.bad') })`))
// persistencia de este bloque (autosave 700ms)
await sleep(1600)
console.log(await evalJs(`(async () => {
  const g = await (await fetch('/api/workspaces/' + S.current + '/graph')).json();
  const p = g.nodes.find((n) => n.type === 'person');
  return JSON.stringify({ oficioDisco: p?.data.oficio, nacDisco: p?.data.birth.date });
})()`))
await evalJs(`S.drawerPersonId = null`)
await sleep(300)

console.log('--- unión monoparental ---')
// Lanzamos sin await dentro del eval: en headless los rAF pueden tardar y una
// promesa pendiente larga hace que CDP la dé por "collected". Sondeamos después.
await evalJs(`(() => {
  window.__soloHecho = false
  S.addPerson({ x: 300, y: 700 }); const m = S.nodes[S.nodes.length-1]; m.data.name='Madre Soltera';
  S.createSoloUnion(m.id, { x: 560, y: 780 }, 'r')
    .then((uid) => {
      const u = S.nodeById(uid);
      const e = S.edges.find(e => e.target === uid);
      S.addPerson({ x: 520, y: 950 }); const kid = S.nodes[S.nodes.length-1]; kid.data.name='Hijo/a';
      S.addChild(uid, kid.id);
      window.__soloInfo = { kind: u.data.kind, aristaMadre: !!e, handle: e?.targetHandle };
      __soloHecho = true;
    })
    .catch(err => { window.__soloInfo = { error: err.message }; __soloHecho = true });
  return true
})()`)
for (let i = 0; i < 30 && !(await evalJs(`window.__soloHecho`)); i++) await sleep(200)
console.log(await evalJs(`JSON.stringify(window.__soloInfo)`))
await sleep(800)
console.log(await evalJs(`JSON.stringify({
  aristasDOM: document.querySelectorAll('.vue-flow__edge').length,
  grisEnStore: (() => { const e = [...S.edges].find(e => e.style?.stroke === '#6b7280'); return !!e })(),
})`))

console.log('--- subcarpetas ---')
console.log(await evalJs(`(async () => {
  const f = (name) => new File([new Uint8Array([0x50,0x4b,0x03,0x04])], name);
  await S.uploadMedia(S.nodes[0].id, [f('Acta Matrimonio 1910.docx')], 'docs');
  await S.uploadMedia(S.nodes[0].id, [f('Foto Boda.jpg')], 'images', 'Fotos/Viejas');
  return JSON.stringify({ docs: S.nodes[0].data.docs, imgs: S.nodes[0].data.images });
})()`))
await sleep(400)
// agrupado verificado por DOM real: abrimos el drawer de la primera persona
console.log(await evalJs(`(async () => {
  const img = S.nodes[0].data.images[0];
  const res = await fetch(img);
  S.drawerPersonId = S.nodes[0].id;
  return JSON.stringify({ servido: res.ok });
})()`))
await sleep(500)
console.log(await evalJs(`JSON.stringify({
  cabecerasCarpeta: [...document.querySelectorAll('.fhead')].map((e) => e.textContent.trim()),
  filasDoc: document.querySelectorAll('.doclist li').length,
  thumbs: document.querySelectorAll('.thumb').length,
  inputsCarpeta: document.querySelectorAll('.folder-in').length,
})`))
await evalJs(`S.drawerPersonId = null`)
await sleep(300)

console.log('--- selección múltiple (ratón real) ---')
// aleja el zoom hasta que todos los nodos queden dentro del viewport alcanzable
for (let i = 0; i < 14; i++) {
  const bottom = await evalJs(
    `Math.max(...S.nodes.map(n => document.querySelector('.vue-flow__node[data-id="' + n.id + '"]')?.getBoundingClientRect().bottom ?? -1))`,
  )
  console.log('  borde inferior:', Math.round(bottom))
  if (bottom < 840) break
  await evalJs(`document.querySelector('.vue-flow__controls-zoomout')?.click()`)
  await sleep(350)
}
const rects = JSON.parse(await evalJs(`JSON.stringify(
  S.nodes.map(n => {
    const el = document.querySelector('.vue-flow__node[data-id="' + n.id + '"]');
    const r = el.getBoundingClientRect();
    return { id: n.id.slice(-4), x: r.x, y: r.y, w: r.width, h: r.height };
  })
)`))
for (const r of rects) console.log('  caja', r.id, Math.round(r.x), Math.round(r.y), r.w, r.h)

// --- selección con ratón real: clic simple elige, Ctrl+clic suma (mecánica de las sondas) ---
const personas = rects.filter((r) => r.w > 60)
const dosUltimas = [...personas].sort((a, b) => a.y - b.y).slice(-2)
const [c1, c2] = dosUltimas
const selNombres = () => evalJs(`JSON.stringify(S.nodes.filter(n => n.selected).map(n => n.data.name))`)
async function clic(r, conCtrl) {
  const x = Math.round(r.x + r.w / 2), y = Math.round(r.y + 12)
  if (conCtrl) await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Control', code: 'ControlLeft', windowsVirtualKeyCode: 17, modifiers: 2 })
  await sleep(120)
  await mouse(x, y, 'mousePressed', conCtrl ? { modifiers: 2 } : {})
  await mouse(x + 1, y + 1, 'mouseMoved', conCtrl ? { modifiers: 2 } : {})
  await mouse(x + 1, y + 1, 'mouseReleased', conCtrl ? { modifiers: 2 } : {})
  if (conCtrl) await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Control', code: 'ControlLeft', windowsVirtualKeyCode: 17 })
  await sleep(350)
}
await clic(c1, false)
console.log('clic simple   →', await selNombres())
await clic(c2, true)
console.log('ctrl+clic     →', await selNombres())

// --- banda PARCIAL: basta que la banda RECORTE las cajas para llevarlas (modo ComfyUI) ---
const xs = rects.map((r) => r.x), ys = rects.map((r) => r.y)
const top2 = [...rects].sort((a, b) => a.y - b.y).slice(0, 2)
const bx1 = Math.min(...xs) - 40, by1 = Math.min(...ys) - 60
// el borde derecho/inferior de la banda CORTA las dos tarjetas a media altura/ancho
const bx2 = top2[1].x + top2[1].w * 0.55
const by2 = Math.max(...top2.map((r) => r.y)) + 20
console.log('  banda recorta:', Math.round(bx1), Math.round(by1), '→', Math.round(bx2), Math.round(by2))
await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16, modifiers: 8 })
await mouse(bx1, by1, 'mousePressed', { modifiers: 8 })
await mouse((bx1 + bx2) / 2, (by1 + by2) / 2, 'mouseMoved', { modifiers: 8 })
await mouse((bx1 + bx2) / 2, (by1 + by2) / 2, 'mouseMoved', { modifiers: 8 })
await mouse(bx2, by2, 'mouseMoved', { modifiers: 8 })
await mouse(bx2, by2, 'mouseReleased', { modifiers: 8 })
await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16 })
await sleep(400)
console.log(await evalJs(`JSON.stringify({ seleccionados: S.nodes.filter(n => n.selected).length })`))
// Supr borra todo lo marcado
await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 })
await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 })
await sleep(500)
console.log(await evalJs(`JSON.stringify({ nodos: S.nodes.length, aristas: S.edges.length,
  nodosDOM: document.querySelectorAll('.vue-flow__node').length })`))

console.log('--- persistencia en disco ---')
await sleep(1500)
console.log(await evalJs(`(async () => {
  const g = await (await fetch('/api/workspaces/' + S.current + '/graph')).json();
  const u = g.nodes.find(n => n.type === 'union');
  return JSON.stringify({ fechaEnDisco: u?.data.date ?? null, nodosRestantes: g.nodes.length });
})()`))

console.log('--- limpieza ---')
console.log(await evalJs(`(async () => { const s = S.current; await S.deleteWorkspace(s); return 'borrado ' + s })()`))
console.log('errores:', await evalJs(`JSON.stringify(window.__errs)`))
for (const m of consoleMsgs.filter((m) => /error/i.test(m)).slice(0, 10)) console.log(' ', m.slice(0, 250))

ws.close()
chrome.kill()
