<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { t } from '../i18n'
import { searchPeople } from '../personSearch'
import { formatFecha } from '../constants'

const props = defineProps({ nodes: { type: Array, required: true }, workspace: { type: String, default: null } })
const emit = defineEmits(['choose'])
const open = ref(false)
const query = ref('')
const input = ref(null)
const trigger = ref(null)
const results = computed(() => searchPeople(props.nodes, query.value))
async function show() { open.value = true; await nextTick(); input.value?.focus() }
function close() { open.value = false; trigger.value?.focus() }
watch(() => props.workspace, () => { open.value = false; query.value = '' })
</script>

<template>
  <div class="person-search" @keydown.esc.stop.prevent="close">
    <button ref="trigger" class="search-open toggle-control" :aria-expanded="open" @click="open ? close() : show()">⌕ {{ t('Buscar personas') }}</button>
    <section v-if="open" class="search-panel" :aria-label="t('Buscar en este árbol')">
      <header><h2>{{ t('Buscar en este árbol') }}</h2><button :aria-label="t('Cerrar')" @click="close">✕</button></header>
      <label>{{ t('Nombre, apodo u oficio') }}
        <input ref="input" v-model="query" type="search" :placeholder="t('Nombre, apodo u oficio')" />
      </label>
      <p v-if="!query.trim()">{{ t('Escribe para buscar en el árbol abierto.') }}</p>
      <template v-else>
        <p role="status">{{ t('Resultados: {count}', { count: results.length }) }}</p>
        <p v-if="!results.length">{{ t('No hay coincidencias.') }}</p>
        <ul v-else>
          <li v-for="person in results" :key="person.id">
            <button class="search-result" :data-person-id="person.id" :aria-pressed="!!person.selected" @click="emit('choose', person.id)">
              <strong>{{ person.data.name || t('Sin nombre') }}</strong>
              <span v-if="person.data.subtitle">{{ person.data.subtitle }}</span>
              <span v-if="person.data.oficio">{{ person.data.oficio }}</span>
              <span v-if="person.data.birth?.date">{{ t('Nacimiento') }}: {{ formatFecha(person.data.birth.date) }}</span>
            </button>
          </li>
        </ul>
      </template>
      <p class="search-hint">{{ t('Pulsa un resultado para localizarlo. Cierra este panel cuando encuentres a la persona.') }}</p>
    </section>
  </div>
</template>

<style scoped>
.person-search { position: absolute; top: 12px; right: 12px; z-index: 6; }
button { border: 1px solid var(--line); border-radius: 7px; padding: 6px 10px; background: var(--card); color: var(--ink); cursor: pointer; }
.search-panel { position: absolute; top: calc(100% + 8px); right: 0; width: 330px; max-width: calc(100vw - 24px); max-height: calc(100dvh - 150px); overflow: auto; padding: 14px; background: var(--card); color: var(--ink); border: 1px solid var(--line-strong); border-radius: 10px; box-shadow: 0 6px 20px rgb(0 0 0 / .18); }
header { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
h2 { margin: 0; font-size: 15px; }
label { display: grid; gap: 5px; margin-top: 12px; font-size: 12px; }
input { width: 100%; padding: 8px; border: 1px solid var(--ink-soft); border-radius: 6px; font: inherit; font-size: 14px; }
p { font-size: 12px; line-height: 1.5; }
ul { padding: 0; margin: 0; list-style: none; display: grid; gap: 6px; }
.search-result { display: grid; gap: 3px; width: 100%; text-align: left; }
.search-result span { font-size: 12px; color: var(--ink-secondary); }
.search-result[aria-pressed='true'] { border: 2px solid var(--color-selected, #111827); }
.search-hint { color: var(--ink-secondary); }
button:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
</style>
