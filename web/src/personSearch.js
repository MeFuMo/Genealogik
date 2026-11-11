const normalize = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().trim()

/** Solo recibe los nodos del árbol abierto; no consulta otros espacios ni adjuntos. */
export function searchPeople(nodes, query) {
  const words = normalize(query).split(/\s+/).filter(Boolean)
  if (!words.length) return []
  return nodes.filter(node => {
    if (node.type !== 'person') return false
    const text = normalize([node.data?.name, node.data?.subtitle, node.data?.oficio].filter(Boolean).join(' '))
    return words.every(word => text.includes(word))
  })
}
