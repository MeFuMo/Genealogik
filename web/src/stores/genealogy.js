import { useGraphActions } from '../composables/useGraphActions'
import { useGraphAutosave } from '../composables/useGraphAutosave'
import { useGraphHistory } from '../composables/useGraphHistory'
import { t } from '../i18n'
import { nextTick, ref } from 'vue'
import { defineStore } from 'pinia'
import * as api from '../api'
import { UNION_KINDS, DESCENT_KINDS, GENDERS, parseFecha } from '../constants'

export const CARD_W = 220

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

  let loading = false
  const { saving, savedAt, saveError, dirty, save, flush, markDirty, beforeRestore, markSaved } = useGraphAutosave({
    snapshot, current, t,
    isLoading: () => loading,
    isRestoring: () => restoringHistory.value,
    writeGraph: api.putGraph,
  })

  const {
    canUndo, canRedo, restoring: restoringHistory, depth: historyDepth,
    reset: resetHistory, commit: commitHistory,
    beginChange: beginHistoryChange, endChange: endHistoryChange, undo, redo,
  } = useGraphHistory({
    snapshot, current, switching,
    isLoading: () => loading,
    beforeRestore,
    afterRestore: markDirty,
    async applyGraph(graph) {
      // Vue Flow debe medir los nodos restaurados antes de reponer sus cables.
      edges.value = []
      nodes.value = graph.nodes
      await nextTick()
      await frames(2)
      edges.value = graph.edges
      refreshAllStyles()
      if (!personById(drawerPersonId.value)) drawerPersonId.value = null
      lightbox.value = null
    },
  })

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
    markSaved()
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

  const { addPerson, connectSpouses, createSoloUnion, attachSpouse, addChild,
    updateUnionKind, setUnionDate, setDivorceDate, removeItems } = useGraphActions({
    nodes, edges, drawerPersonId, freshPerson, frames, cardWidth: CARD_W,
    history: { commit: commitHistory, begin: beginHistoryChange, end: endHistoryChange },
    styles: { spouse: styleSpouseEdge, descent: refreshEdgeStyle, refresh: refreshAllStyles },
  })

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
