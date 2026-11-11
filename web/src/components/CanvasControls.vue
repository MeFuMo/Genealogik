<script setup>
import { computed } from 'vue'
import { Controls, ControlButton } from '@vue-flow/controls'
import { useVueFlow } from '@vue-flow/core'
import { t } from '../i18n'
import { useGenealogy } from '../stores/genealogy'

const { zoomIn, zoomOut, fitView, viewport, minZoom, maxZoom } = useVueFlow()
const store = useGenealogy()
const interactive = computed(() => store.editing)
const lockLabel = computed(() => interactive.value ? t('Cambiar a modo consulta') : t('Cambiar a modo edición'))
</script>

<template>
  <Controls :show-zoom="false" :show-fit-view="false" :show-interactive="false">
    <ControlButton class="vue-flow__controls-zoomin" :title="t('Acercar')" :aria-label="t('Acercar')" :disabled="viewport.zoom >= maxZoom" @click="zoomIn()">+</ControlButton>
    <ControlButton class="vue-flow__controls-zoomout" :title="t('Alejar')" :aria-label="t('Alejar')" :disabled="viewport.zoom <= minZoom" @click="zoomOut()">−</ControlButton>
    <ControlButton class="vue-flow__controls-fitview" :title="t('Ajustar vista')" :aria-label="t('Ajustar vista')" @click="fitView()">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5" fill="none" stroke="currentColor" stroke-width="2" /></svg>
    </ControlButton>
    <ControlButton class="vue-flow__controls-interactive toggle-control" :disabled="store.restoringHistory || !!store.graphBusy" :title="lockLabel" :aria-label="t('Modo edición')" :aria-pressed="interactive" @click="store.editing = !store.editing">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="5" y="10" width="14" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="2" />
        <path :d="interactive ? 'M8 10V7a4 4 0 0 1 8 0' : 'M8 10V7a4 4 0 0 1 8 0v3'" fill="none" stroke="currentColor" stroke-width="2" />
      </svg>
    </ControlButton>
  </Controls>
  <div class="workspace-mode" :class="{ 'is-consultation': !interactive }">
    <span role="status" aria-live="polite"><strong>{{ interactive ? t('Modo edición') : t('Modo consulta') }}</strong></span>
    <button :disabled="store.restoringHistory || !!store.graphBusy" :title="lockLabel" @click="store.editing = !store.editing">{{ lockLabel }}</button>
  </div>
</template>

<style scoped>
.workspace-mode { position: absolute; bottom: 16px; left: 54px; z-index: 5; display: grid; gap: 5px; padding: 10px 12px; border: 2px solid var(--edit-border); border-radius: 9px; background: var(--edit-surface); color: var(--ink); box-shadow: 0 3px 10px rgb(0 0 0 / .12); font-size: 13px; max-width: calc(100% - 270px); }
.workspace-mode.is-consultation { border-color: var(--consult-border); background: var(--consult-surface); }
button { padding: 0; border: 0; background: transparent; color: var(--ink); text-align: left; text-decoration: underline; font-size: 12px; cursor: pointer; }
@media (max-width: 600px) { .workspace-mode { max-width: calc(100% - 72px); bottom: 178px; } }
</style>
