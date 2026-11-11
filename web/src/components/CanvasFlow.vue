<script setup>
import { t } from "../i18n"
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { traceLineage } from '../lineage'
import { VueFlow, useVueFlow } from '@vue-flow/core'
import { Background } from '@vue-flow/background'
import { MiniMap } from '@vue-flow/minimap'
import { Controls } from '@vue-flow/controls'
import '@vue-flow/minimap/dist/style.css'
import '@vue-flow/controls/dist/style.css'
import { useGenealogy } from '../stores/genealogy'
import { UNION_KINDS } from '../constants'
import PersonNode from './PersonNode.vue'
import UnionNode from './UnionNode.vue'
import FechaParcial from './FechaParcial.vue'

const store = useGenealogy()
const { screenToFlowCoordinate, getSelectedNodes, getSelectedEdges, fitView } = useVueFlow()

const newName = ref('')
const showAncestors = ref(false)
const showDescendants = ref(false)
const lineageMode = computed(() => showAncestors.value
  ? (showDescendants.value ? 'both' : 'ancestors')
  : (showDescendants.value ? 'descendants' : ''))
const selectedPerson = computed(() => {
  const people = getSelectedNodes.value.filter(n => n.type === 'person')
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

async function startWorkspace() {
  const name = newName.value.trim()
  if (!name) return
  try {
    await store.createWorkspace(name)
    newName.value = ''
    fitView()
  } catch (err) {
    alert(t("No se pudo crear el espacio: ") + err.message)
  }
}

const selectedUnion = computed(() => {
  const sel = getSelectedNodes.value.filter((n) => n.type === 'union')
  return sel.length === 1 ? sel[0] : null
})

function linkAllowed({ source, target, sourceHandle, targetHandle }) {
  if (source === target) return false
  const st = store.nodeById(source)?.type
  const tt = store.nodeById(target)?.type
  // OJO: estas reglas validan también las aristas creadas por código (createGraphEdges
  // de Vue Flow filtra con este mismo predicado). Deben reflejar TODA la topología
  // del modelo: persona→persona (gatillo de unión), persona⇄unión y unión→hijo.
  if (st === 'person' && tt === 'person') return sourceHandle === 'r' && targetHandle === 'l'
  if (st === 'person' && tt === 'union') return ['sl', 's2'].includes(targetHandle)
  if (st === 'union' && tt === 'person') {
    return (sourceHandle === 'kids' && targetHandle === 't') || (sourceHandle === 's2' && targetHandle === 'l')
  }
  return false
}

function onConnect(params) {
  connectedThisDrag = true
  if (!linkAllowed(params)) return
  const st = store.nodeById(params.source)?.type
  const tt = store.nodeById(params.target)?.type
  if (st === 'person' && tt === 'person') store.connectSpouses(params.source, params.target)
  else if (st === 'person' && tt === 'union') store.attachSpouse(params.source, params.target, params.targetHandle)
  else store.addChild(params.source, params.target)
}

// --- unión monoparental: soltar un cable lateral de persona sobre el vacío ---
let pendingSideDrop = null
let connectedThisDrag = false

function onConnectStart({ nodeId, handleId }) {
  connectedThisDrag = false
  const n = store.nodeById(nodeId)
  pendingSideDrop =
    n?.type === 'person' && ['l', 'r'].includes(handleId) ? { nodeId, handleId } : null
}

async function onConnectEnd(ev) {
  const pending = pendingSideDrop
  pendingSideDrop = null
  if (!pending || connectedThisDrag || !(ev.target instanceof Element)) return
  // solo sobre el pane desnudo: ni nodos, ni aristas, ni handles
  if (!ev.target.closest('.vue-flow__pane')) return
  if (ev.target.closest('.vue-flow__node, .vue-flow__edge')) return
  const pos = screenToFlowCoordinate({ x: ev.clientX, y: ev.clientY })
  await store.createSoloUnion(pending.nodeId, pos, pending.handleId)
}

/** Doble clic sobre el lienzo vacío = nueva persona (Vue Flow no emite paneDoubleClick). */
function onCanvasDblClick(ev) {
  if (!(ev.target instanceof Element)) return
  if (!ev.target.closest('.vue-flow__pane')) return
  if (ev.target.closest('.vue-flow__node, .vue-flow__edge')) return
  const pos = screenToFlowCoordinate({ x: ev.clientX, y: ev.clientY })
  store.addPerson(pos)
}

function onDeleteKey(e) {
  const el = document.activeElement
  if (el && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable)) return
  if ((e.ctrlKey || e.metaKey) && !e.altKey) {
    const key = e.key.toLowerCase()
    if (key === 'z' || key === 'y') {
      e.preventDefault()
      if (!e.repeat) {
        if (key === 'y' || e.shiftKey) store.redo()
        else store.undo()
      }
      return
    }
  }
  if (e.key !== 'Delete' && e.key !== 'Backspace') return
  const nIds = getSelectedNodes.value.map((n) => n.id)
  const eIds = getSelectedEdges.value.map((n) => n.id)
  if (nIds.length || eIds.length) store.removeItems(nIds, eIds)
}

onMounted(() => window.addEventListener('keydown', onDeleteKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onDeleteKey))

function minimapColor(n) {
  if (n.type === 'union') return UNION_KINDS[n.data.kind]?.color || '#999'
  return '#8a7f6d'
}

</script>

<template>
  <div class="canvas-wrap" @dblclick="onCanvasDblClick">
    <div v-if="store.current && store.nodes.length" class="lineage-toolbar" :aria-label="t('Resaltar parentesco')" role="group">
      <span>{{ t('Resaltar parentesco') }}</span>
      <button :disabled="!selectedPerson" :aria-pressed="showAncestors" @click="showAncestors = !showAncestors">
        {{ t('Ascendientes') }}
      </button>
      <button :disabled="!selectedPerson" :aria-pressed="showDescendants" @click="showDescendants = !showDescendants">
        {{ t('Descendientes') }}
      </button>
      <span v-if="!selectedPerson" class="lineage-hint">{{ t('Selecciona una persona') }}</span>
      <span v-else class="lineage-hint">{{ selectedPerson.data.name || t('Sin nombre') }}</span>
    </div>
    <VueFlow
      v-model:nodes="store.nodes"
      v-model:edges="store.edges"
      :delete-key-code="null"
      :is-valid-connection="linkAllowed"
      :default-edge-options="{ type: 'default' }"
      :zoom-on-double-click="false"
      :selection-key-code="true"
      selection-mode="partial"
      :pan-on-drag="[1]"
      fit-view-on-init
      @connect="onConnect"
      @connect-start="onConnectStart"
      @connect-end="onConnectEnd"
      @node-drag-start="store.beginHistoryChange"
      @node-drag-stop="store.endHistoryChange"
      @selection-drag-start="store.beginHistoryChange"
      @selection-drag-stop="store.endHistoryChange"
    >
      <Background pattern-color="#cfc4ad" :gap="24" />
      <MiniMap pannable zoomable :node-color="minimapColor" />
      <Controls />

      <template #node-person="{ id }">
        <PersonNode :id="id" />
      </template>
      <template #node-union="{ id }">
        <UnionNode :id="id" @cycle="store.updateUnionKind(id, $event)" />
      </template>
    </VueFlow>

    <!-- Barra flotante cuando hay una unión seleccionada -->
    <div v-if="selectedUnion" class="union-toolbar">
      <span class="ut-label">{{ t("Vínculo:") }}</span>
      <button
        v-for="(k, key) in UNION_KINDS"
        :key="key"
        class="ut-btn"
        :class="{ active: selectedUnion.data.kind === key }"
        :style="{ '--c': k.color }"
        @click="store.updateUnionKind(selectedUnion.id, key)"
      >
        {{ k.label }}
      </button>
      <label class="ut-date">{{ selectedUnion.data.kind === 'marriage' ? t('Matrimonio') : t('Fecha') }}
        <FechaParcial
          :model-value="selectedUnion.data.date || ''"
          @update:model-value="store.setUnionDate(selectedUnion.id, $event)"
          @keydown.stop
        />
      </label>
      <label v-if="selectedUnion.data.kind === 'marriage'" class="ut-date">{{ t("Divorcio") }}
        <FechaParcial
          :model-value="selectedUnion.data.divorceDate || ''"
          @update:model-value="store.setDivorceDate(selectedUnion.id, $event)"
          @keydown.stop
        />
      </label>
      <button class="ut-del" @click="store.removeItems([selectedUnion.id], [])">{{ t("Eliminar unión") }}</button>
    </div>

    <!-- Pista de uso: se oculta para siempre tras crear la primera persona -->
    <div v-if="store.current && !store.nodes.length" class="hint-chip">
      {{ t("Doble clic → nueva persona · une dos cajas arrastrando entre puntos laterales · monoparental: suelta el cable lateral en el vacío · arrastra en el vacío para marcar varias · Ctrl+clic suma · Supr borra") }}
    </div>

    <!-- Estado vacío: sin workspace -->
    <div v-if="!store.current" class="welcome">
      <div class="welcome-card">
        <h1>🌳 Genealogik</h1>
        <p>{{ t("Nombra este espacio con los dos apellidos que se cruzan:") }}</p>
        <form @submit.prevent="startWorkspace">
          <input v-model="newName" :placeholder="t('Ej: García × Martínez')" required />
          <button type="submit">{{ t("Crear árbol") }}</button>
        </form>
        <p v-if="store.workspaces.length" class="hint">
          {{ t('o abre uno existente arriba a la izquierda') }}
        </p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.canvas-wrap {
  position: relative;
  width: 100%;
  height: 100%;
}

.lineage-toolbar {
  position: absolute;
  top: 12px;
  left: 12px;
  right: 12px;
  z-index: 5;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  width: fit-content;
  max-width: calc(100% - 24px);
  padding: 7px 10px;
  border: 1px solid #d8cdb4;
  border-radius: 10px;
  background: #fffdf6;
  box-shadow: 0 3px 10px rgba(60, 45, 20, .1);
  font-size: 12px;
}
.lineage-toolbar button {
  border: 1px solid #d8cdb4;
  border-radius: 6px;
  background: #faf6ec;
  color: #57534e;
  padding: 5px 8px;
  cursor: pointer;
}
.lineage-toolbar button[aria-pressed='true'] { background: #57534e; color: white; }
.lineage-toolbar button:disabled { opacity: .5; cursor: default; }
.lineage-hint { color: #78716c; max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.union-toolbar {
  flex-wrap: wrap;
  max-width: calc(100% - 36px);
  width: max-content;
  position: absolute;
  bottom: 18px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 6px;
  background: #fffdf6;
  border: 1px solid #d8cdb4;
  border-radius: 10px;
  padding: 6px 10px;
  box-shadow: 0 4px 14px rgba(60, 45, 20, 0.15);
  z-index: 5;
}
.ut-label {
  font-size: 12px;
  color: #78716c;
}
.ut-btn {
  border: 1px solid transparent;
  background: none;
  padding: 4px 10px;
  border-radius: 7px;
  cursor: pointer;
  font-size: 13px;
}
.ut-btn:hover {
  border-color: var(--c);
  color: var(--c);
}
.ut-btn.active {
  background: var(--c);
  color: #fff;
}
.ut-date {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-left: 8px;
  font-size: 12px;
  color: #78716c;
}
.ut-date input {
  width: 150px;
  border: 1px solid #d8cdb4;
  border-radius: 6px;
  padding: 3px 7px;
  font-size: 12.5px;
  background: #fffef9;
}
.ut-del {
  margin-left: 8px;
  border: none;
  background: none;
  color: #b91c1c;
  cursor: pointer;
  font-size: 12px;
}
.ut-del:hover {
  text-decoration: underline;
}

.welcome {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  z-index: 6;
}

.hint-chip {
  position: absolute;
  top: 12px;
  left: 50%;
  transform: translateX(-50%);
  background: #fffdf6;
  border: 1px solid #d8cdb4;
  border-radius: 999px;
  padding: 7px 16px;
  font-size: 12.5px;
  color: #78716c;
  box-shadow: 0 3px 10px rgba(60, 45, 20, 0.1);
  z-index: 5;
}
.welcome-card {
  background: #fffdf6;
  border: 1px solid #d8cdb4;
  border-radius: 14px;
  padding: 34px 40px;
  box-shadow: 0 10px 30px rgba(60, 45, 20, 0.18);
  text-align: center;
}
.welcome-card h1 {
  font-family: Georgia, serif;
  margin: 0 0 10px;
  color: #44403c;
}
.welcome-card form {
  display: flex;
  gap: 8px;
  margin-top: 14px;
}
.welcome-card input {
  border: 1px solid #d8cdb4;
  border-radius: 8px;
  padding: 8px 12px;
  min-width: 240px;
  font-size: 14px;
}
.welcome-card button {
  border: none;
  background: #57534e;
  color: #fffdf6;
  border-radius: 8px;
  padding: 8px 16px;
  cursor: pointer;
}
.hint {
  font-size: 12px;
  color: #a8a29e;
  margin-top: 12px;
}
</style>
