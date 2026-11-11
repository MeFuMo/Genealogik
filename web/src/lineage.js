/** Recorre parentesco directo sin convertir las parejas o hermanos en familiares directos. */
export function traceLineage(nodes, edges, personId, mode) {
  const visibleNodes = new Set()
  const visibleEdges = new Set()
  const types = new Map(nodes.map(n => [n.id, n.type]))
  if (types.get(personId) !== 'person' || !['ancestors', 'descendants', 'both'].includes(mode)) {
    return { nodes: visibleNodes, edges: visibleEdges }
  }
  visibleNodes.add(personId)
  const parents = new Map()
  const children = new Map()
  const parentUnions = new Map()
  const childUnions = new Map()
  const add = (map, key, value) => {
    if (!map.has(key)) map.set(key, [])
    map.get(key).push(value)
  }
  for (const edge of edges) {
    const source = types.get(edge.source)
    const target = types.get(edge.target)
    if (source === 'union' && target === 'person' && edge.sourceHandle === 'kids' && edge.targetHandle === 't') {
      const link = { person: edge.target, union: edge.source, edge: edge.id }
      add(children, link.union, link)
      add(childUnions, link.person, link)
    } else {
      let person, union
      if (source === 'person' && target === 'union' && ['sl', 's2'].includes(edge.targetHandle)) {
        person = edge.source; union = edge.target
      } else if (source === 'union' && target === 'person' && edge.sourceHandle === 's2' && edge.targetHandle === 'l') {
        person = edge.target; union = edge.source
      } else continue
      const link = { person, union, edge: edge.id }
      add(parents, union, link)
      add(parentUnions, person, link)
    }
  }
  function walk(up) {
    const visited = new Set([personId])
    const queue = [personId]
    for (let i = 0; i < queue.length; i++) {
      for (const link of (up ? childUnions : parentUnions).get(queue[i]) || []) {
        for (const relative of (up ? parents : children).get(link.union) || []) {
          visibleNodes.add(link.union)
          visibleNodes.add(relative.person)
          visibleEdges.add(link.edge)
          visibleEdges.add(relative.edge)
          if (!visited.has(relative.person)) {
            visited.add(relative.person)
            queue.push(relative.person)
          }
        }
      }
    }
  }
  // Dos recorridos independientes: bajar desde un ancestro incluiría hermanos y primos.
  if (mode !== 'descendants') walk(true)
  if (mode !== 'ancestors') walk(false)
  return { nodes: visibleNodes, edges: visibleEdges }
}
