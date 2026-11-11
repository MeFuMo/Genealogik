/** Chrome headless + árbol ficticio en memoria. No usa el servidor ni data/. */
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { createServer } from 'node:http'
import { readFileSync, writeFileSync, mkdtempSync, rmSync, mkdirSync, readdirSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve, join, relative, isAbsolute } from 'node:path'
import { createServer as createViteServer } from '../web/node_modules/vite/dist/node/index.js'

const dist = fileURLToPath(new URL('../web/dist/', import.meta.url))
const tempRoot = fileURLToPath(new URL('./', import.meta.url))
const profile = mkdtempSync(join(tempRoot, '.lineage-chrome-'))
const downloads = join(profile, 'downloads')
mkdirSync(downloads)
const person = (id, x, y) => ({ id, type: 'person', position: { x, y }, data: {
  name: id, subtitle: '', oficio: ['root', 'sibling'].includes(id) ? 'Labrador' : '', gender: 'x', notes: id === 'root' ? 'Fixture note' : '', images: [], docs: [],
  birth: { date: '', doubtful: false }, death: { date: '', doubtful: false },
} })
const union = (id, x, y) => ({ id, type: 'union', position: { x, y }, data: { kind: 'marriage', date: '', divorceDate: '' } })
const edge = (source, target, sourceHandle, targetHandle) => ({ id: `${source}-${target}`, source, target, sourceHandle, targetHandle })
const graph = { version: 1, name: 'Fixture', nodes: [
  person('father', 80, 0), person('mother', 600, 0), union('parents', 440, 45),
  person('root', 150, 260), person('sibling', 600, 260), union('family', 440, 305), person('child', 350, 520),
], edges: [edge('father', 'parents', 'r', 'sl'), edge('parents', 'mother', 's2', 'l'),
  edge('parents', 'root', 'kids', 't'), edge('parents', 'sibling', 'kids', 't'),
  edge('root', 'family', 'r', 'sl'), edge('family', 'child', 'kids', 't')] }
let writes = 0
let exportOptions = null
const vite = process.argv.includes('--source') ? await createViteServer({
  root: fileURLToPath(new URL('../web/', import.meta.url)),
  optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true },
}) : null
const server = createServer((req, res) => {
  if (req.url.startsWith('/api/')) {
    if (req.url.endsWith('/export-html') || req.url.endsWith('/export-gedcom')) {
      const gedcom = req.url.endsWith('/export-gedcom')
      let body = ''
      req.on('data', chunk => { body += chunk })
      req.on('end', () => {
        exportOptions = JSON.parse(body)
        const result = spawnSync(fileURLToPath(new URL('../.venv/Scripts/python.exe', import.meta.url)), ['-X', 'utf8', '-c',
          `import json,sys; from server.${gedcom ? 'gedcom_export' : 'html_export'} import create_export; g,o=json.load(sys.stdin); f,n,m=create_export(g,"fixture","tests",**o); sys.stdout.buffer.write(f.read()); f.close()`],
          { input: JSON.stringify([graph, exportOptions]), cwd: fileURLToPath(new URL('../', import.meta.url)), windowsHide: true })
        if (result.status !== 0) { res.writeHead(500); res.end(result.stderr); return }
        res.setHeader('Content-Type', gedcom ? 'application/octet-stream' : 'text/html')
        const filename = gedcom ? `fixture-${exportOptions.version}.${exportOptions.include_media ? 'gdz' : 'ged'}` : 'fixture.html'
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
        res.end(result.stdout)
      })
      return
    }
    if (req.url === '/api/backup') {
      res.setHeader('Content-Type', 'application/zip')
      res.end(Buffer.from('504b0506000000000000000000000000000000000000', 'hex'))
      return
    }
    res.setHeader('Content-Type', 'application/json')
    if (req.method === 'PUT') { writes++; res.end('{"ok":true}'); return }
    res.end(JSON.stringify(req.url === '/api/workspaces' ? [{ slug: 'fixture', name: 'Fixture' }] : graph))
    return
  }
  if (vite) { vite.middlewares(req, res, () => res.writeHead(404).end()); return }
  const path = resolve(dist, '.' + (req.url === '/' ? '/index.html' : req.url.split('?')[0]))
  const rel = relative(dist, path)
  if (rel.startsWith('..') || isAbsolute(rel)) { res.writeHead(403).end(); return }
  try {
    res.setHeader('Content-Type', path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : 'text/html')
    res.end(readFileSync(path))
  } catch { res.writeHead(404).end() }
})
await new Promise(r => server.listen(0, '127.0.0.1', r))
const chrome = spawn(process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', [
  '--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=0',
  `--user-data-dir=${profile}`, '--window-size=1400,1000', 'about:blank',
], { stdio: 'ignore', windowsHide: true })
let ws
const sleep = ms => new Promise(r => setTimeout(r, ms))
async function until(fn) {
  for (let i = 0; i < 100; i++) { const result = await fn(); if (result) return result; await sleep(100) }
  throw new Error('Timeout esperando Chrome o la interfaz')
}
try {
  chrome.on('error', err => { throw err })
  const port = await until(() => {
    try { return readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch { return null }
  })
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
  ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject })
  let sequence = 0
  const pending = new Map()
  ws.onmessage = event => {
    const message = JSON.parse(event.data)
    if (pending.has(message.id)) { pending.get(message.id)(message); pending.delete(message.id) }
  }
  const send = (method, params = {}) => new Promise(resolve => {
    const id = ++sequence; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params }))
  })
  const evaluate = async expression => {
    const response = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (response.error || response.result.exceptionDetails) throw new Error(JSON.stringify(response))
    return response.result.result.value
  }
  await send('Page.enable')
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads })
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('genealogik.language','es');window.__errors=[];window.addEventListener('error',e=>__errors.push(e.message));window.addEventListener('unhandledrejection',e=>__errors.push(String(e.reason)));` })
  await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` })
  await until(() => evaluate(`document.querySelectorAll('.vue-flow__node').length === 7`))
  // Dejar que Vue Flow termine la normalización inicial antes de medir cambios.
  await sleep(1000)
  const initialWrites = writes
  if (vite) {
    assert.equal(await evaluate(`document.querySelector('.workspace-mode strong').textContent`), 'Modo edición')
    assert.equal(await evaluate(`document.querySelector('.vue-flow__controls-interactive').title`), 'Cambiar a modo consulta')
    await select('root')
    assert.equal(await evaluate(`!!document.querySelector('.drawer')`), true, 'Clicking a person opens its editor in edit mode')
    await evaluate(`document.querySelector('.vue-flow__controls-interactive').click()`)
    await until(() => evaluate(`document.querySelector('.vue-flow__controls-interactive').getAttribute('aria-pressed') === 'false'`))
    assert.equal(await evaluate(`document.querySelector('.vue-flow__node[data-id="root"]').classList.contains('draggable')`), false)
    assert.equal(await evaluate(`document.querySelector('.vue-flow__controls-interactive').title`), 'Cambiar a modo edición')
    assert.equal(await evaluate(`document.querySelector('.workspace-mode strong').textContent`), 'Modo consulta')
    await until(() => evaluate(`!document.querySelector('.drawer')`))
    await evaluate(`document.querySelector('.vue-flow__pane').dispatchEvent(new MouseEvent('dblclick',{bubbles:true,clientX:300,clientY:300}))`)
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 })
    assert.equal(await evaluate(`document.querySelectorAll('.vue-flow__node').length`), 7, 'View mode prevents creation and deletion')
    const relationBefore = await evaluate(`document.querySelector('.unode').title`)
    await evaluate(`document.querySelector('.unode').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))`)
    assert.equal(await evaluate(`document.querySelector('.unode').title`), relationBefore, 'View mode prevents cycling relationship types')
    await evaluate(`document.querySelector('.vue-flow__node[data-id="root"] .expand').click()`)
    assert.equal(await evaluate(`document.querySelector('.vue-flow__node[data-id="root"] .notes').textContent`), 'Fixture note')
    assert.equal(await evaluate(`!!document.querySelector('.vue-flow__node[data-id="root"] .edit')`), false)
    await evaluate(`document.querySelector('.workspace-mode button').click()`)
    await until(() => evaluate(`document.querySelector('.vue-flow__node[data-id="root"]').classList.contains('draggable')`))
    assert.equal(await evaluate(`document.querySelectorAll('.language-switcher li').length`), 8)
    const colorsLabels = { es: 'Preferencias', en: 'Preferences', 'ca-valencia': 'Preferències', gl: 'Preferencias', eu: 'Hobespenak', fr: 'Préférences', it: 'Preferenze', de: 'Einstellungen' }
    for (const [code, label] of Object.entries(colorsLabels)) {
      await evaluate(`document.querySelector('.language-switcher summary').click();document.querySelector('.language-switcher button[lang="${code}"]').click()`)
      await until(() => evaluate(`document.documentElement.lang === '${code}'`))
      assert.equal(await evaluate(`document.querySelector('.appearance-open').textContent`), label)
      assert.equal(await evaluate(`document.querySelector('.language-switcher').open`), false)
      await evaluate(`document.querySelector('.help-menu summary').click()`)
      assert.equal(await evaluate(`document.querySelector('.help-menu').open`), true)
      assert.equal(await evaluate(`document.querySelectorAll('.help-panel h3').length`), 6)
      assert.equal(await evaluate(`document.querySelectorAll('.help-panel li').length`), 24)
      await evaluate(`document.querySelector('.help-menu summary').click()`)
    }
    assert.equal(await evaluate(`!!document.querySelector('[data-blue-stripe="true"]')`), true)
    await evaluate(`document.querySelector('.language-switcher button[lang="es"]').click()`)
    await evaluate(`document.querySelector('.search-open').click()`)
    await until(() => evaluate(`!!document.querySelector('.search-panel input')`))
    await evaluate(`const input=document.querySelector('.search-panel input');input.value='LABRÁDOR';input.dispatchEvent(new Event('input',{bubbles:true}))`)
    await until(() => evaluate(`document.querySelectorAll('.search-result').length === 2`))
    for (const id of ['root', 'sibling']) {
      await evaluate(`document.querySelector('.search-result[data-person-id="${id}"]').click()`)
      await sleep(400)
      assert.equal(await evaluate(`document.querySelector('.vue-flow__node[data-id="${id}"]').classList.contains('selected')`), true)
      assert.equal(await evaluate(`!!document.querySelector('.search-panel')`), true, 'Search stays open while reviewing matches')
      assert.ok(await evaluate(`(() => {const n=document.querySelector('.vue-flow__node[data-id="${id}"]').getBoundingClientRect();const c=document.querySelector('.vue-flow').getBoundingClientRect();return Math.abs(n.x+n.width/2-c.x-c.width/2)<3})()`), 'Result is centered in the canvas')
    }
    await evaluate(`document.querySelector('.search-panel header button').click()`)
    assert.equal(await evaluate(`!!document.querySelector('.search-panel')`), false)
    await evaluate(`document.querySelector('.vue-flow__controls-fitview').click()`)
    await sleep(300)
  }
  async function select(id) {
    const point = await evaluate(`(() => {const r=document.querySelector('.vue-flow__node[data-id="${id}"] .head').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+12}})()`)
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 })
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 })
    await until(() => evaluate(`document.querySelector('.vue-flow__node[data-id="${id}"]').classList.contains('selected')`))
  }
  const highlighted = () => evaluate(`[...document.querySelectorAll('.vue-flow__node.lineage-relative')].map(n=>n.dataset.id).sort()`)
  const toggle = async (id, direction) => {
    await evaluate(`(() => {const menu=document.querySelector('.vue-flow__node[data-id="${id}"] .lineage-menu');if(!menu.open) menu.querySelector('summary').click();menu.querySelector('input[data-direction="${direction}"]').click()})()`)
    await sleep(50)
    await evaluate(`document.querySelector('.vue-flow__node[data-id="${id}"] .lineage-menu summary').click()`)
  }
  assert.equal(await evaluate(`document.querySelectorAll('.lineage-menu input').length`), 10)
  await toggle('root', 'ancestors')
  assert.deepEqual(await highlighted(), ['father', 'mother', 'parents', 'root'])
  await toggle('root', 'descendants')
  assert.deepEqual(await highlighted(), ['child', 'family', 'father', 'mother', 'parents', 'root'])
  await select('child')
  assert.deepEqual(await highlighted(), ['child', 'family', 'father', 'mother', 'parents', 'root'], 'Selection does not replace comparisons')
  await toggle('root', 'descendants')
  await toggle('sibling', 'ancestors')
  assert.deepEqual(await highlighted(), ['father', 'mother', 'parents', 'root', 'sibling'])
  assert.equal(await evaluate(`document.querySelectorAll('.vue-flow__node[data-id="father"] .comparison-stripe span').length`), 2)
  assert.equal(await evaluate(`document.querySelectorAll('.comparison-badges').length`), 0, 'Badges are hidden outside color-blind mode')
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.vue-flow__node[data-id="child"]')).opacity`), '0.18')
  assert.ok(await evaluate(`document.querySelector('.vue-flow__edge[data-id="parents-father"] .vue-flow__edge-path')?.style.getPropertyValue('--comparison-stroke') || document.querySelector('.vue-flow__edge[data-id="father-parents"] .vue-flow__edge-path')?.style.getPropertyValue('--comparison-stroke')`))
  await evaluate(`document.querySelector('.appearance-open').click()`)
  assert.equal(await evaluate(`document.querySelector('.appearance-dialog').open`), true)
  if (vite) {
    const preferencesBefore = await evaluate(`JSON.stringify(['genealogik.colors','genealogik.customColors','genealogik.colorBlindMode','genealogik.theme'].map(key=>localStorage.getItem(key)))`)
    const comparisonBefore = await evaluate(`getComputedStyle(document.querySelector('.vue-flow__node[data-id="father"] .comparison-stripe span')).backgroundColor`)
    await evaluate(`(() => {const theme=document.querySelector('select[name="theme"]');theme.value='dark';theme.dispatchEvent(new Event('change',{bubbles:true}));const color=document.querySelector('input[name="comparison-A"]');color.value='#00ffff';color.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('input[name="colorBlindMode"]').click()})()`)
    await evaluate(`document.querySelector('.appearance-dialog .cancel').click()`)
    assert.equal(await evaluate(`JSON.stringify(['genealogik.colors','genealogik.customColors','genealogik.colorBlindMode','genealogik.theme'].map(key=>localStorage.getItem(key)))`), preferencesBefore, 'Cancel restores persisted preferences')
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('.vue-flow__node[data-id="father"] .comparison-stripe span')).backgroundColor`), comparisonBefore)
    await evaluate(`document.querySelector('.appearance-open').click()`)
    await until(() => evaluate(`document.querySelector('.appearance-dialog').open`))
    assert.ok(await evaluate(`document.querySelector('.export-data').getBoundingClientRect().bottom + 15 < document.querySelector('.appearance-dialog .done').getBoundingClientRect().top`), 'ZIP export is separated from Accept')
    await evaluate(`const select=document.querySelector('select[name="theme"]');select.value='dark';select.dispatchEvent(new Event('change',{bubbles:true}))`)
    assert.equal(await evaluate(`document.documentElement.getAttribute('data-theme')`), 'dark')
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('.canvas-wrap')).backgroundColor`), 'rgb(21, 26, 34)')
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('.pcard')).backgroundColor`), 'rgb(35, 42, 52)')
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('.appearance-dialog')).backgroundColor`), 'rgb(35, 42, 52)')
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('.vue-flow__minimap')).backgroundColor`), 'rgb(28, 36, 48)')
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] })
    await evaluate(`document.querySelector('select[name="theme"]').value='system';document.querySelector('select[name="theme"]').dispatchEvent(new Event('change',{bubbles:true}))`)
    assert.equal(await evaluate(`document.documentElement.getAttribute('data-theme')`), 'dark')
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] })
    await until(() => evaluate(`document.documentElement.getAttribute('data-theme') === 'light'`))
    await evaluate(`document.querySelector('select[name="theme"]').value='light';document.querySelector('select[name="theme"]').dispatchEvent(new Event('change',{bubbles:true}))`)
    assert.equal(await evaluate(`localStorage.getItem('genealogik.theme')`), 'light')
  }
  await evaluate(`document.querySelector('input[name="colorBlindMode"]').click()`)
  assert.equal(await evaluate(`localStorage.getItem('genealogik.colorBlindMode')`), 'true')
  assert.equal(await evaluate(`document.querySelector('.vue-flow__node[data-id="father"] .comparison-badges').textContent`), 'A · B')
  if (vite) {
    await evaluate(`document.querySelector('.export-data').click()`)
    await until(() => readdirSync(downloads).includes('genealogik-data.zip'))
    assert.equal(readFileSync(join(downloads, 'genealogik-data.zip')).subarray(0, 2).toString(), 'PK')
  }
  await evaluate(`(() => {const input=document.querySelector('input[name="comparison-A"]');input.value='#8b0000';input.dispatchEvent(new Event('input',{bubbles:true}))})()`)
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.vue-flow__node[data-id="father"] .comparison-stripe span')).backgroundColor`), 'rgb(139, 0, 0)')
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.lineage-root .pcard')).outlineStyle`), 'double')
  await evaluate(`(() => {const input=document.querySelector('input[name="highlight"]');input.value='#8b0000';input.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.appearance-dialog .done').click()})()`)
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('genealogik.colors')).highlight`), '#8b0000')
  if (process.argv.includes('--screenshot')) {
    await evaluate(`document.querySelector('.drawer .close')?.click()`)
    await sleep(300)
    const screenshot = await send('Page.captureScreenshot', { format: 'png' })
    const output = fileURLToPath(new URL('../server/build/comparison-preview.png', import.meta.url))
    writeFileSync(output, Buffer.from(screenshot.result.data, 'base64'))
    await evaluate(`document.querySelector('select[name="theme"]').value='dark';document.querySelector('select[name="theme"]').dispatchEvent(new Event('change',{bubbles:true}))`)
    await sleep(100)
    const darkScreenshot = await send('Page.captureScreenshot', { format: 'png' })
    writeFileSync(fileURLToPath(new URL('../server/build/dark-preview.png', import.meta.url)), Buffer.from(darkScreenshot.result.data, 'base64'))
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('.vue-flow__node[data-id="father"] .comparison-stripe span')).backgroundColor`), 'rgb(139, 0, 0)', 'Customized comparison colors survive a theme change')
    await evaluate(`document.querySelector('select[name="theme"]').value='light';document.querySelector('select[name="theme"]').dispatchEvent(new Event('change',{bubbles:true}))`)
  }
  await evaluate(`document.querySelector('.comparison-legend > button').click()`)
  assert.deepEqual(await highlighted(), [])
  await sleep(900)
  assert.equal(writes, initialWrites, 'Comparison settings must not save the tree')
  await send('Page.reload')
  await until(() => evaluate(`document.querySelectorAll('.vue-flow__node').length === 7`))
  assert.equal(await evaluate(`getComputedStyle(document.documentElement).getPropertyValue('--color-highlight').trim()`), '#8b0000')
  await sleep(1000)
  const beforePanWrites = writes
  const background = await evaluate(`(() => {
    for(let y=150;y<750;y+=60) for(let x=80;x<1250;x+=80)
      if(document.elementFromPoint(x,y)?.classList.contains('vue-flow__pane')) return {x,y};
    return null;
  })()`)
  assert.ok(background, 'Finds empty canvas space')
  const rootRect = () => evaluate(`(() => {const r=document.querySelector('.vue-flow__node[data-id="root"]').getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom}})()`)
  const beforePan = await rootRect()
  const beforeMask = await evaluate(`document.querySelector('.vue-flow__minimap-mask').getAttribute('d')`)
  if (vite) {
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('.vue-flow__minimap-mask')).vectorEffect`), 'non-scaling-stroke')
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('.vue-flow__minimap-mask')).strokeWidth`), '2px')
    assert.notEqual(await evaluate(`getComputedStyle(document.querySelector('.vue-flow__minimap-mask')).stroke`), 'none')
  }
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...background, button: 'left', buttons: 1, clickCount: 1 })
  for (let step = 1; step <= 5; step++) await send('Input.dispatchMouseEvent', {
    type: 'mouseMoved', x: background.x + 14 * step, y: background.y + 9 * step, button: 'left', buttons: 1,
  })
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.vue-flow__pane')).cursor`), 'grabbing')
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: background.x + 70, y: background.y + 45, button: 'left', buttons: 0, clickCount: 1 })
  const afterPan = await rootRect()
  assert.ok(Math.abs(afterPan.x - beforePan.x - 70) < 2, 'Left drag pans horizontally')
  assert.ok(Math.abs(afterPan.y - beforePan.y - 45) < 2, 'Left drag pans vertically')
  assert.notEqual(await evaluate(`document.querySelector('.vue-flow__minimap-mask').getAttribute('d')`), beforeMask, 'Minimap frame tracks the viewport')
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.vue-flow__pane')).cursor`), 'grab')
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16, modifiers: 8 })
  const start = { x: afterPan.x - 10, y: afterPan.y - 10 }
  const end = { x: afterPan.right + 10, y: afterPan.bottom + 10 }
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...start, button: 'left', buttons: 1, clickCount: 1, modifiers: 8 })
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...end, button: 'left', buttons: 1, modifiers: 8 })
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...end, button: 'left', buttons: 0, clickCount: 1, modifiers: 8 })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16 })
  assert.equal(await evaluate(`document.querySelector('.vue-flow__node[data-id="root"]').classList.contains('selected')`), true, 'Shift drag selects a person')
  const afterSelection = await rootRect()
  assert.ok(Math.abs(afterSelection.x - afterPan.x) < 2, 'Shift selection does not pan')
  await sleep(900)
  assert.equal(writes, beforePanWrites, 'Panning and rectangle selection do not change tree data')
  if (vite) {
    await evaluate(`document.querySelector('.vue-flow__edge[data-id="family-child"]').dispatchEvent(new MouseEvent('click',{bubbles:true}))`)
    await until(() => evaluate(`!!document.querySelector('.union-toolbar select')`))
    await evaluate(`const select=document.querySelector('.union-toolbar select');select.value='adopt';select.dispatchEvent(new Event('change',{bubbles:true}))`)
    assert.equal(await evaluate(`document.querySelector('.union-toolbar select').value`), 'adopt')
    assert.notEqual(await evaluate(`document.querySelector('.vue-flow__edge[data-id="family-child"] .vue-flow__edge-path').style.strokeDasharray`), '')
    await evaluate(`document.querySelector('.workspace-mode button').click()`)
    await until(() => evaluate(`!document.querySelector('.union-toolbar select')`))
  }
  assert.deepEqual(await evaluate('window.__errors'), [])
  if (vite) {
    await evaluate(`document.querySelector('.export-tree').click()`)
    await until(() => evaluate(`!!document.querySelector('dialog[open] form')`))
    await evaluate(`document.querySelector('.tree-export-dialog input[name=media]').click()`)
    await evaluate(`{const s=document.querySelector('.tree-export-dialog select[name=format]');s.value='5.5.1';s.dispatchEvent(new Event('change',{bubbles:true}))}`)
    await until(() => evaluate(`!document.querySelector('.tree-export-dialog input[name=media]')`))
    await evaluate(`document.querySelector('.tree-export-dialog button[type=submit]').click()`)
    await until(() => readdirSync(downloads).includes('fixture-5.5.1.ged'))
    assert.equal(exportOptions.include_media, false, '5.5.1 clears attachment selection from HTML')
    const ged5 = readFileSync(join(downloads, 'fixture-5.5.1.ged'), 'utf8')
    assert.ok(ged5.includes('2 VERS 5.5.1'))
    assert.ok(!ged5.includes(' OBJE'))
    await until(() => evaluate(`!document.querySelector('.tree-export-dialog').open`))
    await evaluate(`document.querySelector('.export-tree').click()`)
    await evaluate(`{const s=document.querySelector('.tree-export-dialog select[name=format]');s.value='7.0';s.dispatchEvent(new Event('change',{bubbles:true}))}`)
    await until(() => evaluate(`!!document.querySelector('.tree-export-dialog input[name=media]')`))
    await evaluate(`document.querySelector('.tree-export-dialog input[name=media]').click()`)
    await evaluate(`document.querySelector('.tree-export-dialog button[type=submit]').click()`)
    await until(() => readdirSync(downloads).includes('fixture-7.0.gdz'))
    assert.equal(exportOptions.include_media, true)
    assert.equal(readFileSync(join(downloads, 'fixture-7.0.gdz')).subarray(0, 2).toString(), 'PK')
    await until(() => evaluate(`!document.querySelector('.tree-export-dialog').open`))
    await evaluate(`document.querySelector('.export-tree').click()`)
    await evaluate(`{const s=document.querySelector('.tree-export-dialog select[name=format]');s.value='html';s.dispatchEvent(new Event('change',{bubbles:true}))}`)
    await evaluate(`document.querySelector('.tree-export-dialog input[name=media]').click()`)
    await evaluate(`{const s=document.querySelector('.tree-export-dialog select[name=scope]');s.value='ancestors';s.dispatchEvent(new Event('change',{bubbles:true}))}`)
    await sleep(50)
    await evaluate(`{const s=document.querySelector('.tree-export-dialog select[name=root]');s.value='root';s.dispatchEvent(new Event('change',{bubbles:true}))}`)
    await evaluate(`document.querySelector('dialog[open] button[type=submit]').click()`)
    await until(() => readdirSync(downloads).includes('fixture.html'))
    assert.equal(exportOptions.scope, 'ancestors')
    assert.equal(exportOptions.root, 'root')
    assert.equal(exportOptions.include_media, false)
    assert.deepEqual(await evaluate('window.__errors'), [])
    // The downloaded artifact runs directly from disk, with no server or frontend imports.
    await send('Page.navigate', { url: pathToFileURL(join(downloads, 'fixture.html')).href })
    await until(() => evaluate(`document.querySelectorAll('#nodes .person').length===3`))
    assert.equal(await evaluate(`document.querySelectorAll('#nodes .union').length`), 1)
    assert.equal(await evaluate(`JSON.parse(document.querySelector('#graph-data').textContent).nodes.some(n=>n.id==='sibling')`), false)
    await evaluate(`{const s=document.querySelector('#search');s.value='labrador';s.dispatchEvent(new Event('input'))}`)
    assert.equal(await evaluate(`document.querySelectorAll('#matches button').length`), 1)
    await evaluate(`document.querySelector('#matches button').click()`)
    assert.ok((await evaluate(`document.querySelector('#info').textContent`)).includes('Fixture note'))
    const viewBefore = await evaluate(`document.querySelector('#canvas').getAttribute('viewBox')`)
    await evaluate(`document.querySelector('#zoom-in').click()`)
    assert.notEqual(await evaluate(`document.querySelector('#canvas').getAttribute('viewBox')`), viewBefore)
    await evaluate(`document.querySelector('#theme').click()`)
    assert.equal(await evaluate(`document.documentElement.classList.contains('dark')`), true)
    await evaluate(`document.querySelector('#info .relative').click()`)
    assert.equal(await evaluate(`document.querySelector('#info h2').textContent`), 'father')
    assert.deepEqual(await evaluate('window.__errors'), [])
    console.log('Chrome: HTML export dialog, branch download and offline viewer search, details, relatives, zoom and dark theme: OK')
    console.log('Chrome: GEDCOM 5.5.1 without attachments and GEDCOM 7 GEDZIP downloads: OK')
  }
  console.log('Chrome: per-card comparisons, shared color stripes, optional badges, preferences and no graph writes: OK')
  console.log('Chrome: left-button background pan, grabbing cursor and Shift-drag selection: OK')
} finally {
  ws?.close()
  chrome.kill()
  await new Promise(r => server.close(r))
  await vite?.close()
  await sleep(500)
  const rel = relative(tempRoot, resolve(profile))
  assert.ok(rel && !rel.startsWith('..') && !isAbsolute(rel))
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
}
