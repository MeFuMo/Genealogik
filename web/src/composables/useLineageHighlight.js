import { computed, ref, watch } from 'vue'
import { traceLineage } from '../lineage'

/** Estado visual del resaltado; no modifica datos persistentes. */
export function useLineageHighlight(store, selectedNodes) {
  const showAncestors = ref(false)
  const showDescendants = ref(false)
  const lineageMode = computed(() => showAncestors.value
    ? (showDescendants.value ? 'both' : 'ancestors')
    : (showDescendants.value ? 'descendants' : ''))
  const selectedPerson = computed(() => {
    const people = selectedNodes.value.filter(n => n.type === 'person')
    return people.length === 1 ? people[0] : null
  })
  const lineage = computed(() => traceLineage(store.nodes, store.edges, selectedPerson.value?.id, lineageMode.value))
  const highlighting = computed(() => !!lineageMode.value && !!selectedPerson.value)
  watch(() => store.current, () => {
    showAncestors.value = false
    showDescendants.value = false
  })
  // Clases de presentación: nunca se serializan en el árbol ni en el historial.
  watch(() => [...store.nodes, ...store.edges], () => {
    for (const node of store.nodes) node.class = () => ({
      'lineage-muted': highlighting.value && !lineage.value.nodes.has(node.id),
      'lineage-relative': highlighting.value && lineage.value.nodes.has(node.id),
      'lineage-root': highlighting.value && selectedPerson.value?.id === node.id,
    })
    for (const edge of store.edges) edge.class = () => ({
      'lineage-muted': highlighting.value && !lineage.value.edges.has(edge.id),
      'lineage-path': highlighting.value && lineage.value.edges.has(edge.id),
    })
  }, { immediate: true })

  return { showAncestors, showDescendants, selectedPerson }
}
