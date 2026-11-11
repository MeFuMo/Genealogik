<script setup>
import { computed, ref } from 'vue'
import { useGenealogy } from '../stores/genealogy'
import { t } from '../i18n'

const props = defineProps({ personId: { type: String, required: true } })
const store = useGenealogy()
const menu = ref(null)
const origin = computed(() => store.comparisons.find(entry => entry.personId === props.personId))
</script>

<template>
  <details ref="menu" class="lineage-menu nodrag nopan" name="card-lineage-menu"
    :style="origin ? { '--color-highlight': origin.color } : undefined"
    @click.stop @dblclick.stop @keydown.esc.stop.prevent="menu.open = false">
    <summary class="toggle-control" :data-active="!!origin" :title="t('Comparación de ramas')" :aria-label="t('Comparación de ramas')">↑↓ <span aria-hidden="true">▾</span></summary>
    <div class="lineage-options">
      <label><input type="checkbox" data-direction="ancestors" :checked="!!origin?.ancestors" @change="store.toggleComparison(personId, 'ancestors')" />{{ t('Ascendientes') }}</label>
      <label><input type="checkbox" data-direction="descendants" :checked="!!origin?.descendants" @change="store.toggleComparison(personId, 'descendants')" />{{ t('Descendientes') }}</label>
    </div>
  </details>
</template>

<style scoped>
.lineage-menu { padding: 0 10px 6px 14px; }
summary { display: inline-flex; align-items: center; gap: 4px; padding: 1px 5px; border: 1px solid var(--line); border-radius: 4px; background: var(--card); color: var(--ink); font-size: 12px; cursor: pointer; list-style: none; }
summary::-webkit-details-marker { display: none; }
summary:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
.lineage-options { display: grid; gap: 5px; padding-top: 6px; }
label { display: flex; align-items: center; gap: 5px; font-size: 12px; cursor: pointer; color: var(--ink); }
input { margin: 0; accent-color: var(--color-highlight, #005fcc); }
</style>
