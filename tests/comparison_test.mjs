import assert from 'node:assert/strict'
import { effectScope, ref, nextTick } from '../web/node_modules/vue/index.mjs'
import { useLineageComparison } from '../web/src/composables/useLineageComparison.js'

const nodes = ref(['g', 'father', 'mother', 'a', 'b', 'child'].map(id => ({ id, type: 'person', data: {} })))
nodes.value.push(...['grandparents', 'parents', 'family'].map(id => ({ id, type: 'union', data: {} })))
const spouse = (person, union) => ({ id: person + union, source: person, target: union, sourceHandle: 'r', targetHandle: 'sl' })
const child = (union, person) => ({ id: union + person, source: union, target: person, sourceHandle: 'kids', targetHandle: 't' })
const edges = ref([spouse('g', 'grandparents'), child('grandparents', 'father'),
  spouse('father', 'parents'), spouse('mother', 'parents'), child('parents', 'a'), child('parents', 'b'),
  spouse('a', 'family'), child('family', 'child')])
const current = ref('one')
const scope = effectScope()
const comparison = scope.run(() => useLineageComparison({ nodes, edges, current }))
try {
  const before = JSON.stringify({ nodes: nodes.value, edges: edges.value })
  comparison.toggleComparison('a', 'ancestors')
  comparison.toggleComparison('b', 'ancestors')
  assert.notEqual(comparison.comparisons.value[0].color, comparison.comparisons.value[1].color)
  assert.equal(comparison.nodeMembership.value.get('g').length, 2, 'Both colors propagate above a shared ancestor')
  assert.equal(comparison.edgeMembership.value.get('grandparentsfather').length, 2)
  assert.equal(comparison.nodeMembership.value.get('child'), undefined)
  comparison.toggleComparison('a', 'descendants')
  assert.equal(comparison.nodeMembership.value.get('child').length, 1)
  assert.equal(comparison.comparisons.value.length, 2)
  comparison.setComparisonColor('a', '#123456')
  assert.equal(comparison.nodeMembership.value.get('g')[0].color, '#123456')
  comparison.setComparisonColor('a', 'invalid')
  assert.equal(comparison.nodeMembership.value.get('g')[0].color, '#123456')
  comparison.removeComparison('b')
  assert.equal(comparison.nodeMembership.value.get('g').length, 1)
  comparison.clearComparisons()
  assert.equal(comparison.nodeMembership.value.size, 0)
  assert.equal(JSON.stringify({ nodes: nodes.value, edges: edges.value }), before)
  comparison.toggleComparison('a', 'ancestors')
  current.value = 'two'
  await nextTick()
  assert.equal(comparison.comparisons.value.length, 0, 'Comparisons do not cross workspaces')
  comparison.toggleComparison('a', 'ancestors')
  nodes.value = nodes.value.filter(n => n.id !== 'a')
  await nextTick()
  assert.equal(comparison.comparisons.value.length, 0, 'Deleted origin cards are removed')
  console.log('Comparisons: independent origins/directions, shared ancestors, color changes, workspace isolation and no mutation: OK')
} finally { scope.stop() }
