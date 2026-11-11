import assert from 'node:assert/strict'
import { traceLineage } from '../web/src/lineage.js'

const nodes = []
const edges = []
const person = id => nodes.push({ id, type: 'person' })
const union = (id, parents, children) => {
  nodes.push({ id, type: 'union' })
  parents.forEach((p, i) => edges.push(i === 1
    ? { id: `${id}-${p}`, source: id, target: p, sourceHandle: 's2', targetHandle: 'l' }
    : { id: `${id}-${p}`, source: p, target: id, sourceHandle: 'r', targetHandle: 'sl' }))
  children.forEach((p, i) => edges.push({ id: `${id}-${p}`, source: id, target: p,
    sourceHandle: 'kids', targetHandle: 't', data: { kind: i ? 'adopt' : 'uncertain' } }))
}
for (const id of ['grandpa', 'grandma', 'father', 'mother', 'uncle', 'cousin', 'root', 'sibling', 'partner', 'child', 'grandchild', 'unrelated']) person(id)
union('grandparents', ['grandpa', 'grandma'], ['father', 'uncle'])
union('parents', ['father', 'mother'], ['root', 'sibling'])
union('uncle-family', ['uncle'], ['cousin'])
union('root-family', ['root', 'partner'], ['child'])
union('child-family', ['child'], ['grandchild'])
const before = JSON.stringify({ nodes, edges })
const sorted = values => [...values].sort()
const ancestors = traceLineage(nodes, edges, 'root', 'ancestors')
assert.deepEqual(sorted(ancestors.nodes), sorted(['root', 'parents', 'father', 'mother', 'grandparents', 'grandpa', 'grandma']))
assert.equal(ancestors.edges.has('parents-sibling'), false)
assert.equal(ancestors.edges.has('grandparents-uncle'), false)
const descendants = traceLineage(nodes, edges, 'root', 'descendants')
assert.deepEqual(sorted(descendants.nodes), sorted(['root', 'root-family', 'child', 'child-family', 'grandchild']))
assert.equal(descendants.edges.has('root-family-partner'), false)
const both = traceLineage(nodes, edges, 'root', 'both')
assert.deepEqual(sorted(both.nodes), sorted(new Set([...ancestors.nodes, ...descendants.nodes])))
for (const id of ['sibling', 'uncle', 'cousin', 'partner', 'unrelated']) assert.equal(both.nodes.has(id), false, id)
const fromBottom = traceLineage(nodes, edges, 'grandchild', 'ancestors')
assert.equal(fromBottom.nodes.has('grandpa'), true, 'Reaches the oldest known generation')
assert.equal(fromBottom.nodes.has('partner'), true, 'Includes both sides of the ancestry')
assert.equal(fromBottom.nodes.has('sibling'), false)
assert.equal(fromBottom.edges.has('root-family-child'), true, 'Includes uncertain/adoptive links without changing their type')
assert.equal(traceLineage(nodes, edges, 'root', '').nodes.size, 0)
assert.equal(traceLineage(nodes, edges, 'missing', 'both').nodes.size, 0)
assert.equal(traceLineage(nodes, edges, 'parents', 'both').nodes.size, 0)
assert.equal(traceLineage(nodes, edges, 'unrelated', 'both').nodes.size, 1)
assert.equal(JSON.stringify({ nodes, edges }), before, 'Highlighting never mutates the tree')
// Old graphs may encode the second partner as person -> union, too.
const legacy = edges.map(e => e.id === 'parents-mother'
  ? { ...e, source: 'mother', target: 'parents', sourceHandle: 'r', targetHandle: 's2' } : e)
assert.deepEqual(sorted(traceLineage(nodes, legacy, 'root', 'ancestors').nodes), sorted(ancestors.nodes))
// Malformed/cyclic input must not hang or highlight missing endpoints.
const cycle = [...edges, { id: 'cycle', source: 'child-family', target: 'root', sourceHandle: 'kids', targetHandle: 't' },
  { id: 'dangling', source: 'ghost', target: 'parents', sourceHandle: 'r', targetHandle: 'sl' }]
assert.ok(traceLineage(nodes, cycle, 'root', 'both').nodes.size <= nodes.length)
assert.equal(traceLineage(nodes, cycle, 'root', 'both').nodes.has('ghost'), false)
console.log('Lineage: generations, both directions, side branches, single parents, legacy links, cycles and no data mutation: OK')
