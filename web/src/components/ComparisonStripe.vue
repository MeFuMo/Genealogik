<script setup>
import { colorBlindMode } from '../appearance'
defineProps({ members: { type: Array, default: () => [] } })
</script>

<template>
  <div v-if="members.length" class="comparison-mark">
    <div class="comparison-stripe" aria-hidden="true"><span v-for="entry in members" :key="entry.personId" :style="{ background: entry.color }" /></div>
    <span v-if="colorBlindMode" class="comparison-badges">{{ members.map(entry => entry.code).join(' · ') }}</span>
  </div>
</template>

<style scoped>
.comparison-mark { position: absolute; top: -9px; left: 0; width: 100%; pointer-events: none; }
.comparison-stripe { height: 6px; display: flex; border-radius: 3px; overflow: hidden; box-shadow: 0 0 0 1px var(--card); }
.comparison-stripe span { flex: 1; min-width: 0; }
.comparison-badges { position: absolute; bottom: 8px; left: 0; padding: 1px 4px; border: 1px solid var(--ink); border-radius: 3px; background: var(--card); color: var(--ink); font: bold 11px/1.3 sans-serif; white-space: nowrap; }
</style>
