import { computed, ref, watch } from 'vue'
import { traceLineage } from '../lineage.js'
import { adaptThemeColor } from '../theme.js'

const palette = ['#0072b2', '#a64b00', '#7030a0', '#006b63', '#b02e66', '#786000', '#334e91', '#555555']
function codeFor(index) {
  let result = ''
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) result = String.fromCharCode(65 + (n - 1) % 26) + result
  return result
}
function colorFor(index) {
  if (index < palette.length) return palette[index]
  return '#' + [37, 71, 113].map(seed => (32 + (index * seed) % 112).toString(16).padStart(2, '0')).join('')
}

/** Comparación visual por persona; independiente de selección, datos e historial. */
export function useLineageComparison({ nodes, edges, current }) {
  const entries = ref([])
  const comparisons = computed(() => entries.value.map(entry => ({ ...entry, color: entry.customColor ? entry.color : adaptThemeColor(entry.color) })))
  let sequence = 0
  function toggleComparison(id, direction) {
    if (!['ancestors', 'descendants'].includes(direction) || !nodes.value.some(n => n.id === id && n.type === 'person')) return
    let entry = entries.value.find(c => c.personId === id)
    if (!entry) {
      entry = { personId: id, code: codeFor(sequence), color: colorFor(sequence++), ancestors: false, descendants: false }
      entries.value.push(entry)
      entry = entries.value[entries.value.length - 1]
    }
    entry[direction] = !entry[direction]
    if (!entry.ancestors && !entry.descendants) removeComparison(id)
  }
  function removeComparison(id) { entries.value = entries.value.filter(c => c.personId !== id) }
  function clearComparisons() { entries.value = []; sequence = 0 }
  function setComparisonColor(id, value) {
    if (!/^#[0-9a-f]{6}$/i.test(value)) return
    const entry = entries.value.find(c => c.personId === id)
    if (entry) { entry.color = value; entry.customColor = true }
  }
  function captureComparisonColors() { return entries.value.map(entry => ({ ...entry })) }
  function restoreComparisonColors(snapshot) {
    for (const entry of entries.value) {
      const previous = snapshot.find(item => item.personId === entry.personId)
      if (previous) { entry.color = previous.color; entry.customColor = previous.customColor }
    }
  }
  const memberships = computed(() => {
    const nodeMap = new Map(), edgeMap = new Map()
    for (const entry of comparisons.value) {
      const origin = { ...entry }
      const mode = origin.ancestors ? (origin.descendants ? 'both' : 'ancestors') : 'descendants'
      const found = traceLineage(nodes.value, edges.value, origin.personId, mode)
      for (const [map, ids] of [[nodeMap, found.nodes], [edgeMap, found.edges]]) {
        for (const id of ids) {
          if (!map.has(id)) map.set(id, [])
          map.get(id).push(origin)
        }
      }
    }
    return { nodes: nodeMap, edges: edgeMap }
  })
  const nodeMembership = computed(() => memberships.value.nodes)
  const edgeMembership = computed(() => memberships.value.edges)
  watch(current, clearComparisons)
  watch(() => nodes.value.map(n => n.id), ids => {
    const existing = new Set(ids)
    entries.value = entries.value.filter(c => existing.has(c.personId))
  })
  watch(() => [...nodes.value, ...edges.value], () => {
    for (const node of nodes.value) node.class = () => ({
      'lineage-muted': comparisons.value.length > 0 && !nodeMembership.value.has(node.id),
      'lineage-relative': nodeMembership.value.has(node.id),
      'lineage-root': comparisons.value.some(c => c.personId === node.id),
    })
    for (const edge of edges.value) edge.class = () => ({
      'lineage-muted': comparisons.value.length > 0 && !edgeMembership.value.has(edge.id),
      'lineage-path': edgeMembership.value.has(edge.id),
    })
  }, { immediate: true })
  return { comparisons, nodeMembership, edgeMembership, toggleComparison, removeComparison, clearComparisons, setComparisonColor, captureComparisonColors, restoreComparisonColors }
}
