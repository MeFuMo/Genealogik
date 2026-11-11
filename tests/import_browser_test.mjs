/** Chrome + API real sobre una carpeta temporal con árboles ficticios. */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer, request } from 'node:http'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join, resolve, relative, isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer as createViteServer } from '../web/node_modules/vite/dist/node/index.js'

const repository = fileURLToPath(new URL('../', import.meta.url))
const tempRoot = join(repository, 'server/build')
const root = mkdtempSync(join(tempRoot, 'import-browser-'))
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
async function until(fn, label) {
  for (let i = 0; i < 150; i++) { const value = await fn(); if (value) return value; await sleep(100) }
  throw new Error('Timeout: ' + label)
}
let backendLog = '', browser, socket, vite, server
const backend = spawn(join(repository, '.venv/Scripts/python.exe'), ['-X', 'utf8', '-u', '-c', `
import sys,socket,base64
from pathlib import Path
from server import storage,html_export,gedcom_export
from tests.gedcom_export_test import sample_graph
root=Path(sys.argv[1])
storage.DATA_DIR=root/'data'; storage.WORKSPACES=storage.DATA_DIR/'workspaces'; storage.TRASH=storage.DATA_DIR/'_trash'
ws=storage.create_workspace('Existing')
g=sample_graph(); original=g['nodes'][0].copy(); original.update(id='original',position={'x':20,'y':20}); original['data']=dict(original['data'],name='Original',notes='Keep me')
storage.save_graph(ws['slug'],dict(name='Existing',version=1,nodes=[original],edges=[]))
source=root/'source-data'; media=source/'workspaces/fixture/media'; media.mkdir(parents=True)
(media/'photo.png').write_bytes(base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aU1sAAAAASUVORK5CYII='))
(media/'doc.pdf').write_bytes(b'%PDF-1.4 fixture')
g['nodes'][3]['data']['images']=['/data/workspaces/fixture/media/photo.png']; g['nodes'][3]['data']['docs']=['/data/workspaces/fixture/media/doc.pdf']
for exporter,options,name in [(html_export,{},'tree.html'),(html_export,{'include_media':True},'tree.zip'),(gedcom_export,{},'tree.ged'),(gedcom_export,{'version':'7.0','include_media':True},'tree.gdz')]:
    file,_,_=exporter.create_export(g,'fixture',source,**options)
    with file: (root/name).write_bytes(file.read())
(root/'invalid.html').write_text('<html>Not a tree</html>')
from server.main import app
import uvicorn
sock=socket.socket(); sock.bind(('127.0.0.1',0)); print('PORT='+str(sock.getsockname()[1]),flush=True)
uvicorn.Server(uvicorn.Config(app,log_level='warning')).run(sockets=[sock])
`, root], { cwd: repository, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
backend.stdout.on('data', chunk => { backendLog += chunk })
backend.stderr.on('data', chunk => { backendLog += chunk })
try {
  const port = await until(() => backendLog.match(/PORT=(\d+)/)?.[1], 'API start: ' + backendLog)
  const api = async path => {
    const response = await fetch(`http://127.0.0.1:${port}${path}`)
    assert.ok(response.ok, path + ': ' + response.status)
    return response.json()
  }
  await until(async () => { try { return (await api('/api/workspaces')).length === 1 } catch { return false } }, 'API ready')
  const original = await api('/api/workspaces/existing/graph')
  vite = await createViteServer({ root: join(repository, 'web'), optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true } })
  server = createServer((req, res) => {
    if (req.url.startsWith('/api/') || req.url.startsWith('/data/')) {
      const proxy = request(`http://127.0.0.1:${port}${req.url}`, { method: req.method, headers: req.headers }, response => {
        res.writeHead(response.statusCode, response.headers); response.pipe(res)
      })
      proxy.on('error', error => res.writeHead(502).end(error.message))
      req.pipe(proxy)
    } else vite.middlewares(req, res, () => res.writeHead(404).end())
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  browser = spawn(process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', [
    '--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${join(root, 'chrome')}`, '--window-size=1100,950', 'about:blank',
  ], { windowsHide: true, stdio: 'ignore' })
  const debugPort = await until(() => { try { return readFileSync(join(root, 'chrome/DevToolsActivePort'), 'utf8').split('\n')[0] } catch { return null } }, 'Chrome')
  const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json`)).json()
  socket = new WebSocket(targets.find(target => target.type === 'page').webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject })
  let sequence = 0
  const pending = new Map()
  socket.onmessage = event => {
    const message = JSON.parse(event.data)
    if (pending.has(message.id)) { pending.get(message.id)(message); pending.delete(message.id) }
  }
  const send = (method, params = {}) => new Promise(resolve => {
    const id = ++sequence; pending.set(id, resolve); socket.send(JSON.stringify({ id, method, params }))
  })
  const evaluate = async expression => {
    const response = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (response.error || response.result.exceptionDetails) throw new Error(JSON.stringify(response))
    return response.result.result.value
  }
  const set = async (selector, value) => evaluate(`{const input=document.querySelector(${JSON.stringify(selector)});input.value=${JSON.stringify(value)};input.dispatchEvent(new Event(input.tagName==='SELECT'?'change':'input',{bubbles:true}))}`)
  async function preview(filename) {
    await evaluate(`document.querySelector('.import-tree').click()`)
    await until(() => evaluate(`document.querySelector('.tree-import-dialog').open`), 'import dialog')
    const dom = await send('DOM.getDocument')
    const node = await send('DOM.querySelector', { nodeId: dom.result.root.nodeId, selector: '.tree-import-dialog input[type=file]' })
    await send('DOM.setFileInputFiles', { nodeId: node.result.nodeId, files: [join(root, filename)] })
    await evaluate(`document.querySelector('.tree-import-dialog button[type=submit]').click()`)
    await until(() => evaluate(`!!document.querySelector('.tree-import-dialog .summary') || !!document.querySelector('.tree-import-dialog .error')`), 'preview: ' + filename)
  }
  async function confirm(filename, target, name, count) {
    await preview(filename)
    assert.equal(await evaluate(`document.querySelector('.tree-import-dialog .error')?.textContent || ''`), '')
    await set('.tree-import-dialog select[name=target]', target)
    if (!target) await set('.tree-import-dialog input[name=name]', name)
    await evaluate(`document.querySelector('.tree-import-dialog button[type=submit]').click()`)
    await until(() => evaluate(`!document.querySelector('.tree-import-dialog').open || !!document.querySelector('.tree-import-dialog .error')`), 'commit: ' + filename)
    assert.equal(await evaluate(`document.querySelector('.tree-import-dialog .error')?.textContent || ''`), '')
    await until(() => evaluate(`document.querySelectorAll('.vue-flow__node').length===${count}`), 'loaded nodes: ' + filename)
    const slug = await evaluate(`document.querySelector('.bar > select').value`)
    await sleep(900)
    return { slug, graph: await api(`/api/workspaces/${slug}/graph`) }
  }
  await send('Page.enable')
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('genealogik.language','es');window.__errors=[];window.addEventListener('error',e=>__errors.push(e.message));window.addEventListener('unhandledrejection',e=>__errors.push(String(e.reason)));` })
  await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` })
  await until(() => evaluate(`document.querySelectorAll('.vue-flow__node').length===1`), 'original tree')
  assert.equal(await evaluate(`{const r=document.querySelector('.import-tree').getBoundingClientRect();r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight}`), true, 'Import button is visible at 1100px')
  await preview('tree.zip')
  assert.ok((await evaluate(`document.querySelector('.tree-import-dialog .summary').textContent`)).includes('2 adjuntos'))
  assert.equal((await api('/api/workspaces')).length, 1, 'Preview does not import')
  await evaluate(`document.querySelector('.tree-import-dialog button[type=button]').click()`)
  assert.deepEqual(await api('/api/workspaces/existing/graph'), original)

  const html = await confirm('tree.zip', '', 'Recovered HTML', 7)
  const maria = html.graph.nodes.find(n => n.data.name === 'María García')
  assert.deepEqual(maria.position, { x: 0, y: 250 })
  assert.equal(maria.data.images.length, 1)
  assert.equal(maria.data.docs.length, 1)
  assert.equal((await fetch(`http://127.0.0.1:${port}${maria.data.images[0]}`)).status, 200)
  assert.equal(html.graph.edges.length, 6)

  const merged = await confirm('tree.ged', 'existing', '', 8)
  assert.equal(merged.slug, 'existing')
  assert.deepEqual(merged.graph.nodes[0], original.nodes[0])
  assert.equal(merged.graph.edges.length, 6)
  assert.equal(new Set(merged.graph.nodes.map(node => node.id)).size, 8)
  assert.ok(merged.graph.nodes.slice(1).every(n => n.position.x > 240))
  const gedzip = await confirm('tree.gdz', '', 'Recovered GEDZIP', 7)
  assert.equal(gedzip.graph.nodes.find(n => n.data.name === 'María García').data.docs.length, 1)
  await confirm('tree.html', '', 'Recovered plain HTML', 7)
  const beforeInvalid = (await api('/api/workspaces')).length
  await preview('invalid.html')
  assert.ok((await evaluate(`document.querySelector('.tree-import-dialog .error').textContent`)).includes('dañado'))
  assert.equal((await api('/api/workspaces')).length, beforeInvalid)
  await evaluate(`document.querySelector('.tree-import-dialog button[type=button]').click()`)
  await evaluate(`document.querySelector('.workspace-mode button').click()`)
  assert.equal(await evaluate(`document.querySelector('.import-tree').disabled`), true)
  assert.deepEqual(await evaluate('window.__errors'), [])
  console.log('Chrome + real API: preview/cancel, new HTML ZIP, GEDCOM merge, GEDZIP/media, plain HTML, malformed input and view-mode guards: OK')
} catch (error) {
  console.error(backendLog)
  throw error
} finally {
  socket?.close(); browser?.kill(); backend.kill()
  await vite?.close()
  if (server) await new Promise(resolve => server.close(resolve))
  await sleep(500)
  const rel = relative(resolve(tempRoot), resolve(root))
  assert.ok(rel && !rel.startsWith('..') && !isAbsolute(rel))
  rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
}
