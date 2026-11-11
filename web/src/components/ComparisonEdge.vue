<script setup>
import { computed, useId } from 'vue'
import { BezierEdge } from '@vue-flow/core'
import { useGenealogy } from '../stores/genealogy'

defineOptions({ inheritAttrs: false })
const props = defineProps(['id', 'sourceX', 'sourceY', 'targetX', 'targetY', 'sourcePosition', 'targetPosition', 'style'])
const store = useGenealogy()
const members = computed(() => store.edgeMembership.get(props.id) || [])
const gradientId = 'comparison-' + useId()
const edgeStyle = computed(() => ({ ...props.style,
  ...(members.value.length ? { '--comparison-stroke': members.value.length > 1 ? `url(#${gradientId})` : members.value[0].color } : {}),
}))
</script>

<template>
  <defs v-if="members.length > 1">
    <linearGradient :id="gradientId" gradientUnits="userSpaceOnUse" :x1="sourceX" :y1="sourceY" :x2="targetX" :y2="targetY">
      <template v-for="(entry, index) in members" :key="entry.personId">
        <stop :offset="index / members.length" :stop-color="entry.color" />
        <stop :offset="(index + 1) / members.length" :stop-color="entry.color" />
      </template>
    </linearGradient>
  </defs>
  <BezierEdge v-bind="{ ...$attrs, ...props }" :style="edgeStyle" />
</template>
