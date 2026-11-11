import { computed, ref, watch } from 'vue'

/** Autoguardado de instantáneas, errores y coordinación de peticiones en curso. */
export function useGraphAutosave({ snapshot, current, isLoading, isRestoring, writeGraph, t }) {
  const saving = ref(false)
  const savedAt = ref(null)
  const lastSaveError = ref(null)
  const saveError = computed(() => lastSaveError.value
    ? t('No se pudo guardar. Tus cambios siguen pendientes. ') + lastSaveError.value.message : '')
  const dirty = ref(false)
  let timer = null
  let revision = 0
  let inFlight = null

  function markDirty() {
    revision++
    dirty.value = true
    clearTimeout(timer)
    timer = setTimeout(() => save().catch(() => {}), 700)
  }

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
      inFlight = writeGraph(slug, graph)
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
      if (!current.value || isLoading() || isRestoring()) return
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

  function beforeRestore() {
    clearTimeout(timer)
    revision++
    dirty.value = true
  }

  function markSaved() {
    savedAt.value = Date.now()
    dirty.value = false
    lastSaveError.value = null
  }

  return { saving, savedAt, saveError, dirty, save, flush, markDirty, beforeRestore, markSaved }
}
