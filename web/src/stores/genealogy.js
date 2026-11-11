import { t } from '../i18n'
import { computed, nextTick, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import * as api from '../api'
import { UNION_KINDS, DESCENT_KINDS, GENDERS, parseFecha } from '../constants'

const uid = () => crypto.randomUUID().slice(0, 8)
export const CARD_W = 220
const CARD_H = 96
const UNION_SIZE = 28

/** Espera n fotros de render: VueFlow necesita medir los handles antes de aceptar cables. */
function frames(n) {
  return new Promise((resolve) => {
    const step = () => (--n > 0 ? requestAnimationFrame(step) : resolve())
    requestAnimationFrame(step)
  })
}

function freshPerson() {
  return {
    name: '',
    subtitle: '',
    oficio: '',
    gender: 'x',
    birth: { date: '', doubtful: false },
    death: { date: '', doubtful: false },
    images: [],
    docs: [],
    notes: '',
  }
}

export const useGenealogy = defineStore('genealogy', () => {
  const workspaces = ref([])
  const current = ref(null)
  const nodes = ref([])
  const edges = ref([])
  const saving = ref(false)
  const savedAt = ref(null)
  const lastSaveError = ref(null)
  const saveError = computed(() => lastSaveError.value
    ? t('No se pudo guardar. Tus cambios siguen pendientes. ') + lastSaveError.value.message : '')
  const dirty = ref(false)
  const switching = ref(false)

  const drawerPersonId = ref(null)
  const lightbox = ref(null)

  // ---------- helpers de grafo ----------
  const nodeById = (id) => nodes.value.find((n) => n.id === id)
  const personById = (id) => {
    const n = nodeById(id)
    return n?.type === 'person' ? n : null
  }

  /** Arista de descendencia: estilo según su tipo (bio/adopt/uncertain). */
  function refreshEdgeStyle(edge) {
    const k = DESCENT_KINDS[edge.data?.kind] || DESCENT_KINDS.bio
    edge.style = { stroke: k.color, strokeWidth: 2 }
    if (k.dash) edge.style.strokeDasharray = k.dash
    edge.label = edge.data?.kind === 'uncertain' ? '?' : undefined
    return edge
  }

  /** Los cables de cónyuges tienen dos formas: persona→unión (entra por sl/s2) o unión→persona (sale por s2). */
  function isSpouseEdge(e) {
    return ['sl', 's2'].includes(e.targetHandle) || e.sourceHandle === 's2'
  }

  // Las aristas de cónyuges toman su estilo del nodo unión al que llegan.
  function styleSpouseEdge(edge) {
    const unionId = nodeById(edge.source)?.type === 'union' ? edge.source : edge.target
    const k = UNION_KINDS[nodeById(unionId)?.data?.kind] || UNION_KINDS.marriage
    edge.style = { stroke: k.color, strokeWidth: 2.5 }
    if (k.dash) edge.style.strokeDasharray = k.dash
    return edge
  }

  function refreshAllStyles() {
    for (const e of edges.value) {
      if (e.sourceHandle === 'kids') refreshEdgeStyle(e)
      else styleSpouseEdge(e)
    }
  }

  // ---------- persistencia ----------
  function snapshot() {
    return {
      version: 1,
      name: wsName(),
      nodes: nodes.value.map((n) => ({
        id: n.id,
        type: n.type,
        position: { x: n.position.x, y: n.position.y },
        data: JSON.parse(JSON.stringify(n.data)),
      })),
      edges: edges.value
        .filter((e) => e.sourceHandle === 'kids' || isSpouseEdge(e))
        .map((e) => ({
          id: e.id,
          source: e.source,
          target: e.target,
          sourceHandle: e.sourceHandle,
          targetHandle: e.targetHandle,
          ...(e.sourceHandle === 'kids' && e.data ? { data: { ...e.data } } : {}),
        })),
    }
  }

  const wsName = () => workspaces.value.find((w) => w.slug === current.value)?.name || ''

  // Historial del contenido persistente: selección, zoom y estilos no crean pasos.
  const past = ref([])
  const future = ref([])
  const pendingHistory = ref(false)
  const restoringHistory = ref(false)
  const historyDepth = ref(0)
  let historyCurrent = ''
  let historyTimer = null
  const canUndo = computed(() => !switching.value && !restoringHistory.value && !historyDepth.value &&
    (past.value.length > 0 || pendingHistory.value))
  const canRedo = computed(() => !switching.value && !restoringHistory.value && !historyDepth.value &&
    !pendingHistory.value && future.value.length > 0)

  function resetHistory() {
    clearTimeout(historyTimer)
    past.value = []
    future.value = []
    pendingHistory.value = false
    historyCurrent = JSON.stringify(snapshot())
  }

  function commitHistory() {
    clearTimeout(historyTimer)
    if (!current.value || loading || restoringHistory.value || historyDepth.value) return
    const state = JSON.stringify(snapshot())
    if (historyCurrent && state !== historyCurrent) {
      past.value.push(historyCurrent)
      if (past.value.length > 100) past.value.shift()
      future.value = []
    }
    historyCurrent = state
    pendingHistory.value = false
  }

  function beginHistoryChange() {
    if (!historyDepth.value) commitHistory()
    historyDepth.value++
  }

  function endHistoryChange() {
    historyDepth.value = Math.max(0, historyDepth.value - 1)
    if (!historyDepth.value) commitHistory()
  }

  async function restoreHistory(state) {
    restoringHistory.value = true
    clearTimeout(timer)
    revision++
    dirty.value = true
    try {
      const graph = JSON.parse(state)
      // Vue Flow debe medir los nodos restaurados antes de reponer sus cables.
      edges.value = []
      nodes.value = graph.nodes
      await nextTick()
      await frames(2)
      edges.value = graph.edges
      refreshAllStyles()
      if (!personById(drawerPersonId.value)) drawerPersonId.value = null
      lightbox.value = null
      historyCurrent = state
      pendingHistory.value = false
    } finally {
      restoringHistory.value = false
      markDirty()
    }
  }

  async function undo() {
    if (!canUndo.value) return
    commitHistory()
    const state = past.value.pop()
    if (!state) return
    future.value.push(historyCurrent)
    await restoreHistory(state)
  }

  async function redo() {
    if (!canRedo.value) return
    const state = future.value.pop()
    past.value.push(historyCurrent)
    await restoreHistory(state)
  }

  let timer = null
  let revision = 0
  let loading = false
  let inFlight = null

  function markDirty() {
    revision++
    dirty.value = true
    clearTimeout(timer)
    timer = setTimeout(() => save().catch(() => {}), 700)
  }

  watch(() => JSON.stringify(snapshot()), (state) => {
    if (!current.value || loading || restoringHistory.value || historyDepth.value) return
    pendingHistory.value = state !== historyCurrent
    if (pendingHistory.value) future.value = []
    clearTimeout(historyTimer)
    historyTimer = setTimeout(commitHistory, 500)
  }, { flush: 'sync' })

  async function save() {
    clearTimeout(timer)
    if (inFlight) {
      await inFlight
      return save()
    }
    if (!current.value || !dirty.value) return
    const slug = current.value
    const version = revision
    saving.value = true
    lastSaveError.value = null
    try {
      const graph = snapshot()
      inFlight = api.putGraph(slug, graph)
      await inFlight
      if (current.value === slug && revision === version) dirty.value = false
      savedAt.value = Date.now()
    } catch (err) {
      lastSaveError.value = err
      throw err
    } finally {
      inFlight = null
      saving.value = false
    }
  }

  async function flush() {
    do { await save() } while (dirty.value)
  }

  watch(
    () => JSON.stringify(snapshot()),
    () => {
      if (!current.value || loading || restoringHistory.value) return
      markDirty()
    },
    { deep: true, flush: 'sync' },
  )

  if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', (event) => {
      if (!dirty.value && !saving.value) return
      event.preventDefault()
      event.returnValue = ''
    })
  }

  // ---------- workspaces ----------
  async function init() {
    workspaces.value = await api.getWorkspaces()
    if (workspaces.value.length) await load(workspaces.value[0].slug)
  }

  async function load(slug) {
    if (switching.value || restoringHistory.value || historyDepth.value) return
    switching.value = true
    try {
    await flush()
    const g = await api.getGraph(slug)
    if (!Array.isArray(g?.nodes) || !Array.isArray(g?.edges) ||
      g.nodes.some(n => !n || !['person', 'union'].includes(n.type) || !n.position || !n.data ||
        typeof n.id !== 'string' || !Number.isFinite(n.position.x) || !Number.isFinite(n.position.y)) ||
      g.edges.some(e => !e || typeof e.source !== 'string' || typeof e.target !== 'string')) {
      throw new Error(t("El árbol contiene datos dañados. No se ha abierto ni modificado."))
    }
    // Incluye cambios hechos mientras llegaba la respuesta del servidor.
    await flush()
    loading = true
    current.value = slug
    drawerPersonId.value = null
    lightbox.value = null
    nodes.value = g.nodes.map((n) => ({ ...n }))
    edges.value = g.edges.map((e) => ({ ...e }))
    normalizaLegado()
    refreshAllStyles()
    savedAt.value = Date.now()
    dirty.value = false
    lastSaveError.value = null
    resetHistory()
    } finally {
      loading = false
      switching.value = false
    }
  }

  /** Fechas de grafos antiguos a formato canónico + campo oficio en personas viejas. */
  function normalizaLegado() {
    for (const n of nodes.value) {
      if (n.type === 'union') {
        const c = parseFecha(n.data.date)
        if (c !== null) n.data.date = c
        const divorce = parseFecha(n.data.divorceDate)
        if (divorce !== null) n.data.divorceDate = divorce
      } else if (n.type === 'person') {
        n.data = { ...freshPerson(), ...n.data }
        if (n.data.oficio === undefined) n.data.oficio = ''
        for (const k of ['birth', 'death']) {
          const f = n.data[k]
          if (f?.date) {
            const c = parseFecha(f.date)
            if (c !== null) f.date = c
          }
        }
      }
    }
  }

  async function createWorkspace(name) {
    await flush()
    const ws = await api.createWorkspace(name)
    workspaces.value.push(ws)
    await load(ws.slug)
  }

  async function deleteWorkspace(slug) {
    await flush()
    await api.deleteWorkspace(slug)
    const wasCurrent = current.value === slug
    workspaces.value = workspaces.value.filter(w => w.slug !== slug)
    if (wasCurrent) {
      current.value = null
      drawerPersonId.value = null
      lightbox.value = null
      nodes.value = []
      edges.value = []
      resetHistory()
      if (workspaces.value.length) await load(workspaces.value[0].slug)
    }
  }

  // ---------- mutaciones de grafo ----------
  function addPerson(pos) {
    commitHistory()
    const n = {
      id: 'p_' + uid(),
      type: 'person',
      position: { x: Math.round(pos.x - CARD_W / 2), y: Math.round(pos.y - CARD_H / 2) },
      data: freshPerson(),
    }
    nodes.value.push(n)
    drawerPersonId.value = n.id
    return n.id
  }

  async function connectSpouses(aId, bId) {
    const a = nodeById(aId)
    const b = nodeById(bId)
    if (!a || !b) return
    beginHistoryChange()
    try {
    const u = {
      id: 'u_' + uid(),
      type: 'union',
      position: {
        x: Math.round((a.position.x + b.position.x) / 2 + CARD_W / 2 - UNION_SIZE / 2),
        y: Math.round((a.position.y + b.position.y) / 2 + CARD_H / 2 - UNION_SIZE / 2),
      },
      data: { kind: 'marriage', date: '', divorceDate: '' },
    }
    nodes.value.push(u)
    // CRÍTICO: sin esta espera, VueFlow aún no conoce los handles del nodo unión,
    // descarta las dos aristas y su sync v-model se carga las del store.
    await nextTick()
    await frames(2)
    edges.value.push(styleSpouseEdge(spouseEdge(aId, u.id, 'r', 'sl')))
    edges.value.push(styleSpouseEdge(spouseEdge(u.id, bId, 's2', 'l')))
    } finally { endHistoryChange() }
  }

  /** Unión monoparental: se crea donde se suelta el cable lateral sobre el vacío. */
  async function createSoloUnion(personId, pos, side = 'r') {
    const p = nodeById(personId)
    if (!p || p.type !== 'person') return
    beginHistoryChange()
    try {
    const u = {
      id: 'u_' + uid(),
      type: 'union',
      position: { x: Math.round(pos.x - UNION_SIZE / 2), y: Math.round(pos.y - UNION_SIZE / 2) },
      data: { kind: 'other', date: '', divorceDate: '' },
    }
    nodes.value.push(u)
    await nextTick()
    await frames(2)
    edges.value.push(
      side === 'l'
        ? styleSpouseEdge(spouseEdge(u.id, personId, 's2', 'l'))
        : styleSpouseEdge(spouseEdge(personId, u.id, 'r', 'sl')),
    )
    return u.id
    } finally { endHistoryChange() }
  }

  function spouseEdge(source, target, sourceHandle, targetHandle) {
    return { id: 'e_' + uid(), source, target, sourceHandle, targetHandle }
  }

  /** Cuelga una persona extra de una unión existente (drag directo sobre el ⭕). */
  function attachSpouse(personId, unionId, unionHandle) {
    commitHistory()
    if (!['sl', 's2'].includes(unionHandle)) return
    const dup = edges.value.some((e) => e.source === personId && e.target === unionId && e.targetHandle === unionHandle)
    if (dup) return
    edges.value.push(styleSpouseEdge(spouseEdge(personId, unionId, 'r', unionHandle)))
  }

  function addChild(uId, pId) {
    commitHistory()
    edges.value.push(refreshEdgeStyle({ ...spouseEdge(uId, pId, 'kids', 't'), data: { kind: 'bio' } }))
  }

  function updateUnionKind(uId, kind) {
    commitHistory()
    const u = nodeById(uId)
    if (!u) return
    u.data.kind = kind
    refreshAllStyles()
  }

  /** Fecha libre de la unión: año, mes-año o fecha completa (texto sin validar). */
  function setUnionDate(uId, date) {
    const u = nodeById(uId)
    if (u) u.data.date = String(date).trim()
  }

  function setDivorceDate(uId, date) {
    const u = nodeById(uId)
    if (u?.type === 'union') u.data.divorceDate = String(date).trim()
  }

  function removeItems(nodeIds, edgeIds) {
    commitHistory()
    const killNodes = new Set(nodeIds)
    const killEdges = new Set(edgeIds)
    edges.value = edges.value.filter((e) => !killEdges.has(e.id) && !killNodes.has(e.source) && !killNodes.has(e.target))
    nodes.value = nodes.value.filter((n) => !killNodes.has(n.id))
    pruneOrphanUnions()
    if (drawerPersonId.value && killNodes.has(drawerPersonId.value)) drawerPersonId.value = null
  }

  /** Una unión sin ninguna arista (ni cónyuges ni hijos) se autodestruye. */
  function pruneOrphanUnions() {
    const connected = new Set(edges.value.flatMap((e) => [e.source, e.target]))
    nodes.value = nodes.value.filter((n) => n.type !== 'union' || connected.has(n.id))
  }

  // ---------- medios ----------
  async function uploadMedia(personId, files, slot, folder = '') {
    const slug = current.value
    const person = personById(personId)
    if (!person) return
    for (const file of files) {
      try {
        if (current.value !== slug) throw new Error(t("El árbol abierto ha cambiado. Vuelve a seleccionar los archivos."))
        const { path } = await api.uploadMedia(slug, file, folder)
        if (current.value !== slug) {
          alert("El archivo se subió al árbol anterior, pero no se vinculó. Vuelve a abrirlo para añadirlo.")
          return
        }
        const activePerson = personById(personId)
        if (activePerson) {
          commitHistory()
          activePerson.data[slot].push(path)
        }
      } catch (err) {
        alert(t('No se pudo subir {name}: {error}', { name: file.name, error: err.message }))
      }
    }
  }

  async function removeMedia(personId, path, slot) {
    const person = personById(personId)
    if (!person) return
    commitHistory()
    // Quitar el vínculo conserva el archivo para poder restaurarlo con Deshacer.
    person.data[slot] = person.data[slot].filter((p) => p !== path)
  }

  // ---------- UI ----------
  function openImages(personId, index = 0) {
    const p = personById(personId)
    if (p?.data.images.length) lightbox.value = { images: [...p.data.images], index }
  }

  function openDoc(path) {
    window.open(path, '_blank')
  }

  return {
    workspaces,
    current,
    nodes,
    edges,
    saving,
    savedAt,
    saveError,
    dirty,
    switching,
    canUndo,
    canRedo,
    restoringHistory,
    undo,
    redo,
    beginHistoryChange,
    endHistoryChange,
    drawerPersonId,
    lightbox,
    nodeById,
    personById,
    init,
    load,
    createWorkspace,
    deleteWorkspace,
    save,
    addPerson,
    connectSpouses,
    attachSpouse,
    addChild,
    createSoloUnion,
    updateUnionKind,
    setUnionDate,
    setDivorceDate,
    removeItems,
    uploadMedia,
    removeMedia,
    openImages,
    openDoc,
    refreshAllStyles,
    GENDERS,
  }
})
