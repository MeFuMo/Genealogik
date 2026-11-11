import { useLineageComparison } from '../web/src/composables/useLineageComparison.js'
import { useWorkspaces } from '../web/src/composables/useWorkspaces.js'
import { usePersonMedia } from '../web/src/composables/usePersonMedia.js'
import { useGraphActions } from '../web/src/composables/useGraphActions.js'
import { useGraphAutosave } from '../web/src/composables/useGraphAutosave.js'
import { useGraphHistory } from '../web/src/composables/useGraphHistory.js'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { computed, ref, watch, nextTick } from '../web/node_modules/vue/index.mjs'
import { createPinia, setActivePinia, defineStore } from '../web/node_modules/pinia/dist/pinia.mjs'

const source = readFileSync(new URL('../web/src/stores/genealogy.js', import.meta.url), 'utf8')
  .replace(/^\uFEFF?import .*\r?\n/gm, '').replace(/export /g, '')
const writes = []
let fail = false
let release
const api = {
  getGraph: async () => ({ nodes: [], edges: [] }),
  putGraph: async (slug, graph) => {
    writes.push({ slug, graph })
    if (fail) throw new Error('offline')
    if (release) await new Promise(resolve => { release = resolve })
  },
}
const makeStore = new Function('ref', 'watch', 'nextTick', 'defineStore', 'api', 'UNION_KINDS', 'DESCENT_KINDS', 'GENDERS', 'parseFecha', 't', 'computed', 'useGraphHistory', 'useGraphAutosave', 'useGraphActions', 'usePersonMedia', 'useWorkspaces', 'useLineageComparison', source + '\nreturn useGenealogy')
setActivePinia(createPinia())
const store = makeStore(ref, watch, nextTick, defineStore, api, {}, {}, {}, x => x, x => x, computed, useGraphHistory, useGraphAutosave, useGraphActions, usePersonMedia, useWorkspaces, useLineageComparison)()
store.workspaces = [{ slug: 'a', name: 'A' }, { slug: 'b', name: 'B' }]
await store.load('a')
store.nodes.push({ id: 'p', type: 'person', position: { x: 0, y: 0 }, data: { name: 'Ana' } })
await store.load('b')
assert.equal(writes[0].slug, 'a')
assert.equal(writes[0].graph.nodes[0].data.name, 'Ana')
assert.equal(store.dirty, false)
store.nodes.push({ id: 'q', type: 'person', position: { x: 0, y: 0 }, data: { name: 'Luis' } })
fail = true
await assert.rejects(store.load('a'), /offline/)
assert.equal(store.current, 'b')
assert.equal(store.dirty, true)
assert.ok(store.saveError)
fail = false
release = true
const saving = store.save()
store.nodes[0].data.name = 'Luisa'
release()
release = null
await saving
assert.equal(store.dirty, true)
await store.save()
assert.equal(writes.at(-1).graph.nodes[0].data.name, 'Luisa')
assert.equal(store.dirty, false)
assert.equal(store.saveError, '')
api.getGraph = async () => ({ nodes: null, edges: [] })
await assert.rejects(store.load('a'), /dañados/)
assert.equal(store.current, 'b')
assert.equal(store.nodes[0].data.name, 'Luisa')
store.nodes.push({ id: 'u', type: 'union', position: { x: 1, y: 1 }, data: { kind: 'marriage', date: '1900' } })
store.setDivorceDate('u', '1920-03')
await store.save()
const persisted = structuredClone(writes.at(-1).graph)
assert.equal(persisted.nodes[1].data.date, '1900')
assert.equal(persisted.nodes[1].data.divorceDate, '1920-03')
api.getGraph = async () => persisted
await store.load('a')
assert.equal(store.nodes[1].data.divorceDate, '1920-03')
store.setDivorceDate('u', '')
await store.save()
assert.equal(writes.at(-1).graph.nodes[1].data.divorceDate, '')
store.nodes[0].class = () => ({ 'lineage-muted': true })
store.nodes[0].selected = true
store.edges.forEach(edge => { edge.class = () => 'lineage-path' })
assert.equal(store.dirty, false, 'Highlighting and selection must not trigger a save')
console.log('Guardado antes de cambiar, fallo recuperable y edición durante guardado: OK')
console.log('Carga dañada conserva árbol abierto; fechas de matrimonio y divorcio independientes: OK')

let imports = 0
api.importTree = async () => {
  imports++
  assert.equal(store.dirty, false, 'Pending edits must be saved before import starts')
  return { workspace: { slug: 'a', name: 'A' } }
}
api.getWorkspaces = async () => [{ slug: 'a', name: 'A' }, { slug: 'b', name: 'B' }]
api.getGraph = async () => structuredClone(writes.at(-1).graph)
store.editing = false
assert.equal(await store.importWorkspace({}, 'a', ''), undefined)
assert.equal(imports, 0, 'Consultation mode cannot import')
store.editing = true
store.nodes[0].data.name = 'Pending edit'
fail = true
await assert.rejects(store.importWorkspace({}, 'a', ''), /offline/)
assert.equal(imports, 0, 'A failed save must prevent import')
fail = false
await store.importWorkspace({}, 'a', '')
assert.equal(imports, 1)
assert.equal(writes.at(-1).graph.nodes[0].data.name, 'Pending edit')
api.getWorkspaces = async () => { throw new Error('reload failed') }
const committed = await store.importWorkspace({}, 'a', '')
assert.equal(imports, 2)
assert.equal(committed.openError, 'reload failed', 'A completed import is distinguished from a failed refresh, preventing accidental retries')
assert.equal(committed.workspace.slug, 'a')
console.log('Importación: guardado previo, modo consulta y fallo al abrir tras importar: OK')
