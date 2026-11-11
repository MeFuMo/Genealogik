<script setup>
import { t } from "../i18n"
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useLineageHighlight } from '../composables/useLineageHighlight'
import LineageToolbar from './LineageToolbar.vue'
import PersonSearch from './PersonSearch.vue'
import { VueFlow, useVueFlow } from '@vue-flow/core'
import { Background } from '@vue-flow/background'
import { MiniMap } from '@vue-flow/minimap'
import CanvasControls from './CanvasControls.vue'
import '@vue-flow/minimap/dist/style.css'
import '@vue-flow/controls/dist/style.css'
import { useGenealogy } from '../stores/genealogy'
import { UNION_KINDS, DESCENT_KINDS } from '../constants'
import PersonNode from './PersonNode.vue'
import UnionNode from './UnionNode.vue'
import FechaParcial from './FechaParcial.vue'

const store = useGenealogy()
const { screenToFlowCoordinate, getSelectedNodes, getSelectedEdges, fitView, findNode, setCenter, setInteractive } = useVueFlow()
watch(() => store.editing, editing => {
  setInteractive(editing)
  if (!editing) store.drawerPersonId = null
}, { immediate: true, flush: 'sync' })

const newName = ref('')
const { showAncestors, showDescendants, selectedPerson } = useLineageHighlight(store, getSelectedNodes)

function locatePerson(id) {
  const person = findNode(id)
  if (person?.type !== 'person') return
  for (const node of store.nodes) node.selected = node.id === id
  for (const edge of store.edges) edge.selected = false
  setCenter(person.position.x + (person.dimensions?.width || 220) / 2,
    person.position.y + (person.dimensions?.height || 96) / 2, { duration: 300 })
}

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
const selectedDescent = computed(() => {
  const selected = getSelectedEdges.value.filter(edge => edge.sourceHandle === 'kids')
  return selected.length === 1 ? selected[0] : null
})

function onNodeClick({ node }) {
  if (store.editing && node.type === 'person') store.drawerPersonId = node.id
}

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
  if (!store.editing) return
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
    store.editing && n?.type === 'person' && ['l', 'r'].includes(handleId) ? { nodeId, handleId } : null
}

async function onConnectEnd(ev) {
  const pending = pendingSideDrop
  pendingSideDrop = null
  if (!store.editing || !pending || connectedThisDrag || !(ev.target instanceof Element)) return
  // solo sobre el pane desnudo: ni nodos, ni aristas, ni handles
  if (!ev.target.closest('.vue-flow__pane')) return
  if (ev.target.closest('.vue-flow__node, .vue-flow__edge')) return
  const pos = screenToFlowCoordinate({ x: ev.clientX, y: ev.clientY })
  await store.createSoloUnion(pending.nodeId, pos, pending.handleId)
}

/** Doble clic sobre el lienzo vacío = nueva persona (Vue Flow no emite paneDoubleClick). */
function onCanvasDblClick(ev) {
  if (!store.editing) return
  if (!(ev.target instanceof Element)) return
  if (!ev.target.closest('.vue-flow__pane')) return
  if (ev.target.closest('.vue-flow__node, .vue-flow__edge')) return
  const pos = screenToFlowCoordinate({ x: ev.clientX, y: ev.clientY })
  store.addPerson(pos)
}

function onDeleteKey(e) {
  if (!store.editing) return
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
    <PersonSearch v-if="store.current" :nodes="store.nodes" :workspace="store.current" @choose="locatePerson" />
    <LineageToolbar
      v-if="store.current && store.nodes.length"
      v-model:ancestors="showAncestors"
      v-model:descendants="showDescendants"
      :selected-person="selectedPerson"
    />
    <VueFlow
      v-model:nodes="store.nodes"
      v-model:edges="store.edges"
      :delete-key-code="null"
      :is-valid-connection="linkAllowed"
      :default-edge-options="{ type: 'default' }"
      :zoom-on-double-click="false"
      selection-key-code="Shift"
      selection-mode="partial"
      :pan-on-drag="[0, 1]"
      :aria-label="t('Arrastra el fondo para desplazarte. Mayús + arrastrar para seleccionar.')"
      fit-view-on-init
      @connect="onConnect"
      @connect-start="onConnectStart"
      @connect-end="onConnectEnd"
      @node-click="onNodeClick"
      @node-drag-start="store.beginHistoryChange"
      @node-drag-stop="store.endHistoryChange"
      @selection-drag-start="store.beginHistoryChange"
      @selection-drag-stop="store.endHistoryChange"
    >
      <Background pattern-color="#cfc4ad" :gap="24" />
      <MiniMap pannable zoomable :node-color="minimapColor" mask-color="rgba(41, 37, 36, 0.2)"
        mask-stroke-color="var(--color-selected, #111827)" :mask-stroke-width="2" :aria-label="t('Minimapa: el marco indica el área visible')" />
      <CanvasControls />

      <template #node-person="{ id }">
        <PersonNode :id="id" />
      </template>
      <template #node-union="{ id }">
        <UnionNode :id="id" @cycle="store.updateUnionKind(id, $event)" />
      </template>
    </VueFlow>

    <!-- Barra flotante cuando hay una unión seleccionada -->
    <div v-if="store.editing && selectedUnion" class="union-toolbar">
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
    <div v-else-if="store.editing && selectedDescent" class="union-toolbar">
      <label class="ut-date">{{ t('Descendencia') }}
        <select :value="selectedDescent.data?.kind || 'bio'" @change="store.updateDescentKind(selectedDescent.id, $event.target.value)">
          <option v-for="(kind, key) in DESCENT_KINDS" :key="key" :value="key">{{ kind.label }}</option>
        </select>
      </label>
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
