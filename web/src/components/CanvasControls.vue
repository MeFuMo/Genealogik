<script setup>
import { computed } from 'vue'
import { Controls, ControlButton } from '@vue-flow/controls'
import { useVueFlow } from '@vue-flow/core'
import { t } from '../i18n'

const { nodesDraggable, nodesConnectable, elementsSelectable, setInteractive,
  zoomIn, zoomOut, fitView, viewport, minZoom, maxZoom } = useVueFlow()
const interactive = computed(() => nodesDraggable.value || nodesConnectable.value || elementsSelectable.value)
const lockLabel = computed(() => interactive.value
  ? t('Bloquear movimiento, conexiones y selección') : t('Desbloquear movimiento, conexiones y selección'))
</script>

<template>
  <Controls :show-zoom="false" :show-fit-view="false" :show-interactive="false">
    <ControlButton class="vue-flow__controls-zoomin" :title="t('Acercar')" :aria-label="t('Acercar')" :disabled="viewport.zoom >= maxZoom" @click="zoomIn()">+</ControlButton>
    <ControlButton class="vue-flow__controls-zoomout" :title="t('Alejar')" :aria-label="t('Alejar')" :disabled="viewport.zoom <= minZoom" @click="zoomOut()">−</ControlButton>
    <ControlButton class="vue-flow__controls-fitview" :title="t('Ajustar vista')" :aria-label="t('Ajustar vista')" @click="fitView()">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5" fill="none" stroke="currentColor" stroke-width="2" /></svg>
    </ControlButton>
    <ControlButton class="vue-flow__controls-interactive" :title="lockLabel" :aria-label="lockLabel" :aria-pressed="!interactive" @click="setInteractive(!interactive)">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="5" y="10" width="14" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="2" />
        <path :d="interactive ? 'M8 10V7a4 4 0 0 1 8 0' : 'M8 10V7a4 4 0 0 1 8 0v3'" fill="none" stroke="currentColor" stroke-width="2" />
      </svg>
    </ControlButton>
  </Controls>
</template>
