import { nextTick } from 'vue'

const uid = () => crypto.randomUUID().slice(0, 8)
const CARD_H = 96
const UNION_SIZE = 28

/** Operaciones del árbol con los mismos límites de historial que usa el editor. */
export function useGraphActions({ nodes, edges, drawerPersonId, history, styles, freshPerson, frames, cardWidth, canEdit = () => true }) {
  const nodeById = id => nodes.value.find(node => node.id === id)

  // ---------- mutaciones de grafo ----------
  function addPerson(pos) {
    if (!canEdit()) return
    history.commit()
    const n = {
      id: 'p_' + uid(),
      type: 'person',
      position: { x: Math.round(pos.x - cardWidth / 2), y: Math.round(pos.y - CARD_H / 2) },
      data: freshPerson(),
    }
    nodes.value.push(n)
    drawerPersonId.value = n.id
    return n.id
  }

  async function connectSpouses(aId, bId) {
    if (!canEdit()) return
    const a = nodeById(aId)
    const b = nodeById(bId)
    if (!a || !b) return
    history.begin()
    try {
      const u = {
        id: 'u_' + uid(),
        type: 'union',
        position: {
          x: Math.round((a.position.x + b.position.x) / 2 + cardWidth / 2 - UNION_SIZE / 2),
          y: Math.round((a.position.y + b.position.y) / 2 + CARD_H / 2 - UNION_SIZE / 2),
        },
        data: { kind: 'marriage', date: '', divorceDate: '' },
      }
      nodes.value.push(u)
      // CRÍTICO: sin esta espera, VueFlow aún no conoce los handles del nodo unión,
      // descarta las dos aristas y su sync v-model se carga las del store.
      await nextTick()
      await frames(2)
      edges.value.push(styles.spouse(spouseEdge(aId, u.id, 'r', 'sl')))
      edges.value.push(styles.spouse(spouseEdge(u.id, bId, 's2', 'l')))
    } finally { history.end() }
  }

  /** Unión monoparental: se crea donde se suelta el cable lateral sobre el vacío. */
  async function createSoloUnion(personId, pos, side = 'r') {
    if (!canEdit()) return
    const p = nodeById(personId)
    if (!p || p.type !== 'person') return
    history.begin()
    try {
      const u = {
        id: 'u_' + uid(),
        type: 'union',
        position: { x: Math.round(pos.x - UNION_SIZE / 2), y: Math.round(pos.y - UNION_SIZE / 2) },
        data: { kind: 'other', date: '', divorceDate: '' },
      }
      nodes.value.push(u)
      await nextTick()
      await frames(2)
      edges.value.push(
        side === 'l'
          ? styles.spouse(spouseEdge(u.id, personId, 's2', 'l'))
          : styles.spouse(spouseEdge(personId, u.id, 'r', 'sl')),
      )
      return u.id
    } finally { history.end() }
  }

  function spouseEdge(source, target, sourceHandle, targetHandle) {
    return { id: 'e_' + uid(), source, target, sourceHandle, targetHandle }
  }

  /** Cuelga una persona extra de una unión existente (drag directo sobre el ⭕). */
  function attachSpouse(personId, unionId, unionHandle) {
    if (!canEdit()) return
    history.commit()
    if (!['sl', 's2'].includes(unionHandle)) return
    const dup = edges.value.some((e) => e.source === personId && e.target === unionId && e.targetHandle === unionHandle)
    if (dup) return
    edges.value.push(styles.spouse(spouseEdge(personId, unionId, 'r', unionHandle)))
  }

  function addChild(uId, pId) {
    if (!canEdit()) return
    history.commit()
    edges.value.push(styles.descent({ ...spouseEdge(uId, pId, 'kids', 't'), data: { kind: 'bio' } }))
  }

  function updateUnionKind(uId, kind) {
    if (!canEdit()) return
    history.commit()
    const u = nodeById(uId)
    if (!u) return
    u.data.kind = kind
    styles.refresh()
  }

  /** Fecha libre de la unión: año, mes-año o fecha completa (texto sin validar). */
  function setUnionDate(uId, date) {
    if (!canEdit()) return
    const u = nodeById(uId)
    if (u) u.data.date = String(date).trim()
  }

  function setDivorceDate(uId, date) {
    if (!canEdit()) return
    const u = nodeById(uId)
    if (u?.type === 'union') u.data.divorceDate = String(date).trim()
  }

  function removeItems(nodeIds, edgeIds) {
    if (!canEdit()) return
    history.commit()
    const killNodes = new Set(nodeIds)
    const killEdges = new Set(edgeIds)
    edges.value = edges.value.filter((e) => !killEdges.has(e.id) && !killNodes.has(e.source) && !killNodes.has(e.target))
    nodes.value = nodes.value.filter((n) => !killNodes.has(n.id))
    pruneOrphanUnions()
    if (drawerPersonId.value && killNodes.has(drawerPersonId.value)) drawerPersonId.value = null
  }

  /** Una unión sin ninguna arista (ni cónyuges ni hijos) se autodestruye. */
  function pruneOrphanUnions() {
    const connected = new Set(edges.value.flatMap((e) => [e.source, e.target]))
    nodes.value = nodes.value.filter((n) => n.type !== 'union' || connected.has(n.id))
  }

  function updateDescentKind(id, kind) {
    if (!canEdit() || !['bio', 'adopt', 'uncertain'].includes(kind)) return
    const edge = edges.value.find(e => e.id === id && e.sourceHandle === 'kids')
    if (!edge) return
    history.commit()
    edge.data = { ...edge.data, kind }
    styles.descent(edge)
  }

  return { addPerson, connectSpouses, createSoloUnion, attachSpouse, addChild,
    updateUnionKind, updateDescentKind, setUnionDate, setDivorceDate, removeItems }
}
