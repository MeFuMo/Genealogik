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

globalThis.requestAnimationFrame = fn => setTimeout(fn, 0)
const source = readFileSync(new URL('../web/src/stores/genealogy.js', import.meta.url), 'utf8')
  .replace(/^\uFEFF?import .*\r?\n/gm, '').replace(/export /g, '')
const graphs = new Map(['a', 'b'].map(slug => [slug, { name: slug, nodes: [], edges: [] }]))
let deletedFiles = 0
const api = {
  getGraph: async slug => structuredClone(graphs.get(slug)),
  putGraph: async (slug, graph) => graphs.set(slug, structuredClone(graph)),
  deleteMedia: async () => { deletedFiles++ },
}
const createStore = new Function('ref', 'watch', 'nextTick', 'defineStore', 'api', 'UNION_KINDS', 'DESCENT_KINDS', 'GENDERS', 'parseFecha', 't', 'computed', 'useGraphHistory', 'useGraphAutosave', 'useGraphActions', 'usePersonMedia', 'useWorkspaces', 'useLineageComparison', source + '\nreturn useGenealogy')
setActivePinia(createPinia())
const store = createStore(ref, watch, nextTick, defineStore, api,
  { marriage: { color: 'blue' }, other: { color: 'grey' } }, { bio: { color: 'black' } }, {}, x => x ?? '', x => x, computed, useGraphHistory, useGraphAutosave, useGraphActions, usePersonMedia, useWorkspaces, useLineageComparison)()
store.workspaces = [{ slug: 'a', name: 'a' }, { slug: 'b', name: 'b' }]
await store.load('a')
assert.equal(store.canUndo, false)
const a = store.addPerson({ x: 100, y: 100 })
const b = store.addPerson({ x: 500, y: 100 })
await store.connectSpouses(a, b)
assert.equal(store.edges.length, 2)
await store.undo()
assert.equal(store.nodes.length, 2, 'One undo removes the complete union')
assert.equal(store.edges.length, 0)
await store.redo()
assert.equal(store.edges.length, 2, 'Redo restores both spouse connections')
const union = store.nodes.find(n => n.type === 'union').id
const child = store.addPerson({ x: 300, y: 400 })
store.addChild(union, child)
store.updateDescentKind(store.edges.find(edge => edge.target === child).id, 'adopt')
assert.equal(store.edges.find(edge => edge.target === child).data.kind, 'adopt')
store.removeItems([a, b, child], [])
assert.equal(store.nodes.length, 0)
await store.undo()
assert.equal(store.nodes.length, 4)
assert.equal(store.edges.length, 3, 'Deleting people and pruning unions is one reversible operation')
store.beginHistoryChange()
const start = { ...store.nodeById(child).position }
for (let i = 0; i < 20; i++) store.nodeById(child).position.x += 5
store.endHistoryChange()
await store.undo()
assert.deepEqual({ ...store.nodeById(child).position }, start)
await store.redo()
assert.equal(store.nodeById(child).position.x, start.x + 100)
store.nodeById(child).data.images.push('/photo.jpg')
await store.removeMedia(child, '/photo.jpg', 'images')
assert.equal(deletedFiles, 0, 'Unlinking keeps attachment bytes available for undo')
await store.undo()
assert.deepEqual([...store.nodeById(child).data.images], ['/photo.jpg'])
store.nodeById(child).data.name = 'Nuevo nombre'
assert.equal(store.canRedo, false, 'A new edit invalidates redo immediately')
await store.undo()
assert.equal(store.nodeById(child).data.name, '')
await store.save()
assert.equal(graphs.get('a').nodes.find(n => n.id === child).data.name, '')
await store.load('b')
assert.equal(store.canUndo, false, 'History never crosses trees')
assert.equal(store.canRedo, false)
const solo = store.addPerson({ x: 0, y: 0 })
await store.createSoloUnion(solo, { x: 200, y: 0 })
await store.undo()
assert.equal(store.nodes.length, 1)
await store.undo()
assert.equal(store.nodes.length, 0)
assert.equal(store.canUndo, false)
await store.redo()
store.nodeById(solo).selected = true
store.nodeById(solo).dimensions = { width: 220, height: 96 }
await store.undo()
assert.equal(store.nodes.length, 0, 'Selection and measurement do not consume undo steps')
await store.save()
// Exercise the actual keyboard handler, including native text-field undo.
const protectedPerson = store.addPerson({ x: 0, y: 0 })
store.personById(protectedPerson).data.images.push('/keep.jpg')
await store.save()
store.editing = false
const protectedGraph = JSON.stringify({ nodes: store.nodes, edges: store.edges })
assert.equal(store.addPerson({ x: 1, y: 1 }), undefined)
store.removeItems([protectedPerson], [])
store.setUnionDate(protectedPerson, '2000')
await store.removeMedia(protectedPerson, '/keep.jpg', 'images')
await store.createWorkspace('Blocked')
await store.deleteWorkspace('b')
await store.undo()
assert.equal(store.canUndo, false)
assert.equal(store.canRedo, false)
assert.equal(JSON.stringify({ nodes: store.nodes, edges: store.edges }), protectedGraph, 'View mode rejects graph, media and workspace edits')
store.editing = true
await store.save()
const canvas = readFileSync(new URL('../web/src/components/CanvasFlow.vue', import.meta.url), 'utf8')
const handlerSource = canvas.slice(canvas.indexOf('function onDeleteKey(e)'), canvas.indexOf('onMounted(() => window.addEventListener'))
const calls = []
const doc = { activeElement: null }
const keyboard = new Function('document', 'store', 'getSelectedNodes', 'getSelectedEdges', handlerSource + '\nreturn onDeleteKey')(
  doc, { editing: true, undo: () => calls.push('undo'), redo: () => calls.push('redo') }, { value: [] }, { value: [] })
const press = (key, extra = {}) => {
  let prevented = false
  keyboard({ key, ctrlKey: true, preventDefault: () => { prevented = true }, ...extra })
  return prevented
}
assert.equal(press('z'), true)
press('y')
press('z', { shiftKey: true })
press('z', { ctrlKey: false, metaKey: true })
assert.deepEqual(calls, ['undo', 'redo', 'redo', 'undo'])
for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT']) {
  doc.activeElement = { tagName }
  assert.equal(press('z'), false)
}
doc.activeElement = { tagName: 'DIV', isContentEditable: true }
assert.equal(press('z'), false)
assert.equal(calls.length, 4)
console.log('Undo/redo: unions, deletion, drag grouping, attachments, edits, persistence and tree isolation: OK')
console.log('Shortcuts: Ctrl/Cmd+Z, Ctrl+Y, Ctrl+Shift+Z and native text-field undo: OK')
