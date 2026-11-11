/** Carga y gestión de árboles, coordinadas con guardado e historial. */
export function useWorkspaces({ state, history, persistence, api, freshPerson, parseFecha, refreshAllStyles, t, canEdit = () => true }) {
  const { workspaces, current, nodes, edges, switching, loading, drawerPersonId, lightbox } = state
  const { restoring: restoringHistory, depth: historyDepth, reset: resetHistory } = history
  const { flush, markSaved } = persistence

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
      loading.value = true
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
      loading.value = false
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
    if (!canEdit()) return
    await flush()
    const ws = await api.createWorkspace(name)
    workspaces.value.push(ws)
    await load(ws.slug)
  }

  async function deleteWorkspace(slug) {
    if (!canEdit()) return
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

  async function importWorkspace(file, target, name) {
    if (!canEdit() || switching.value || restoringHistory.value || historyDepth.value) return
    await flush()
    const result = await api.importTree(file, target, name)
    try {
      workspaces.value = await api.getWorkspaces()
      await load(result.workspace.slug)
    } catch (error) {
      return { ...result, openError: error.message }
    }
    return result
  }

  return { init, load, createWorkspace, deleteWorkspace, importWorkspace }
}
