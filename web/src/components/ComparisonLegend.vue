<script setup>
import { useGenealogy } from '../stores/genealogy'
import { colorBlindMode } from '../appearance'
import { t } from '../i18n'
const store = useGenealogy()
</script>

<template>
  <section v-if="store.comparisons.length" class="comparison-legend" :aria-label="t('Comparación de ramas')">
    <strong>{{ t('Comparación de ramas') }}</strong>
    <ul>
      <li v-for="entry in store.comparisons" :key="entry.personId">
        <span class="swatch" :style="{ background: entry.color }" aria-hidden="true" />
        <span v-if="colorBlindMode" class="comparison-badges">{{ entry.code }}</span>
        <span class="name">{{ store.personById(entry.personId)?.data.name || t('Sin nombre') }}</span>
        <span>{{ entry.ancestors ? '↑' : '' }}{{ entry.descendants ? '↓' : '' }}</span>
        <button :aria-label="t('Quitar comparación de {name}', { name: store.personById(entry.personId)?.data.name || t('Sin nombre') })" @click="store.removeComparison(entry.personId)">✕</button>
      </li>
    </ul>
    <button @click="store.clearComparisons">{{ t('Quitar comparaciones') }}</button>
  </section>
</template>

<style scoped>
.comparison-legend { position: absolute; top: 12px; left: 12px; z-index: 5; max-width: min(360px, calc(100% - 160px)); max-height: 35%; overflow: auto; padding: 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); color: var(--ink); font-size: 12px; box-shadow: 0 3px 10px rgb(0 0 0 / .12); }
ul { list-style: none; margin: 8px 0; padding: 0; display: grid; gap: 5px; }
li { display: flex; align-items: center; gap: 6px; }
.swatch { width: 16px; height: 10px; flex: 0 0 16px; border: 1px solid rgb(0 0 0 / .2); }
.name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
button { padding: 3px 6px; border: 1px solid var(--line); background: var(--card); border-radius: 4px; cursor: pointer; color: var(--ink); }
</style>
