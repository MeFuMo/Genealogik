import { computed, ref, watch } from 'vue'

/** Historial de instantáneas; el almacén se encarga de aplicar el grafo restaurado. */
export function useGraphHistory({ snapshot, current, switching, isLoading, applyGraph, beforeRestore, afterRestore, canEdit = () => true }) {
  const past = ref([])
  const future = ref([])
  const pending = ref(false)
  const restoring = ref(false)
  const depth = ref(0)
  let currentState = ''
  let timer = null
  const canUndo = computed(() => canEdit() && !switching.value && !restoring.value && !depth.value &&
    (past.value.length > 0 || pending.value))
  const canRedo = computed(() => canEdit() && !switching.value && !restoring.value && !depth.value &&
    !pending.value && future.value.length > 0)

  function reset() {
    clearTimeout(timer)
    past.value = []
    future.value = []
    pending.value = false
    currentState = JSON.stringify(snapshot())
  }

  function commit() {
    clearTimeout(timer)
    if (!current.value || isLoading() || restoring.value || depth.value) return
    const state = JSON.stringify(snapshot())
    if (currentState && state !== currentState) {
      past.value.push(currentState)
      if (past.value.length > 100) past.value.shift()
      future.value = []
    }
    currentState = state
    pending.value = false
  }

  function beginChange() {
    if (!depth.value) commit()
    depth.value++
  }

  function endChange() {
    depth.value = Math.max(0, depth.value - 1)
    if (!depth.value) commit()
  }

  async function restore(state) {
    restoring.value = true
    beforeRestore()
    try {
      await applyGraph(JSON.parse(state))
      currentState = state
      pending.value = false
    } finally {
      restoring.value = false
      afterRestore()
    }
  }

  async function undo() {
    if (!canUndo.value) return
    commit()
    const state = past.value.pop()
    if (!state) return
    future.value.push(currentState)
    await restore(state)
  }

  async function redo() {
    if (!canRedo.value) return
    const state = future.value.pop()
    past.value.push(currentState)
    await restore(state)
  }

  watch(() => JSON.stringify(snapshot()), state => {
    if (!current.value || isLoading() || restoring.value || depth.value) return
    pending.value = state !== currentState
    if (pending.value) future.value = []
    clearTimeout(timer)
    timer = setTimeout(commit, 500)
  }, { flush: 'sync' })

  return { canUndo, canRedo, restoring, depth, reset, commit, beginChange, endChange, undo, redo }
}
