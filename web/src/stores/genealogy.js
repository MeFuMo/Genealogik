import { useWorkspaces } from '../composables/useWorkspaces'
import { useLineageComparison } from '../composables/useLineageComparison'
import { usePersonMedia } from '../composables/usePersonMedia'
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
  const editing = ref(true)

  const drawerPersonId = ref(null)
  const lightbox = ref(null)
  const comparison = useLineageComparison({ nodes, edges, current })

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

  const loading = ref(false)
  const { saving, savedAt, saveError, dirty, save, flush, markDirty, beforeRestore, markSaved } = useGraphAutosave({
    snapshot, current, t,
    isLoading: () => loading.value,
    isRestoring: () => restoringHistory.value,
    writeGraph: api.putGraph,
  })

  const {
    canUndo, canRedo, restoring: restoringHistory, depth: historyDepth,
    reset: resetHistory, commit: commitHistory,
    beginChange: beginHistoryChange, endChange: endHistoryChange, undo, redo,
  } = useGraphHistory({
    snapshot, current, switching,
    canEdit: () => editing.value,
    isLoading: () => loading.value,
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

  const { init, load, createWorkspace, deleteWorkspace, importWorkspace } = useWorkspaces({
    state: { workspaces, current, nodes, edges, switching, loading, drawerPersonId, lightbox },
    history: { restoring: restoringHistory, depth: historyDepth, reset: resetHistory },
    persistence: { flush, markSaved },
    api, freshPerson, parseFecha, refreshAllStyles, t,
    canEdit: () => editing.value,
  })

  const { addPerson, connectSpouses, createSoloUnion, attachSpouse, addChild,
    updateUnionKind, updateDescentKind, setUnionDate, setDivorceDate, removeItems } = useGraphActions({
    nodes, edges, drawerPersonId, freshPerson, frames, cardWidth: CARD_W,
    history: { commit: commitHistory, begin: beginHistoryChange, end: endHistoryChange },
    styles: { spouse: styleSpouseEdge, descent: refreshEdgeStyle, refresh: refreshAllStyles },
    canEdit: () => editing.value,
  })

  const { uploadMedia, removeMedia, openImages, openDoc } = usePersonMedia({
    current, personById, lightbox, commitHistory, uploadFile: api.uploadMedia, t,
    canEdit: () => editing.value,
  })

  return {
    ...comparison,
    workspaces,
    current,
    nodes,
    edges,
    saving,
    savedAt,
    saveError,
    dirty,
    switching,
    editing,
    canUndo,
    canRedo,
    restoringHistory,
    graphBusy: historyDepth,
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
    importWorkspace,
    save,
    flush,
    addPerson,
    connectSpouses,
    attachSpouse,
    addChild,
    createSoloUnion,
    updateUnionKind,
    updateDescentKind,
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
