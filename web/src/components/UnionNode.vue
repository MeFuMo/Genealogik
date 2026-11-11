<script setup>
import { t } from "../i18n"
import { computed } from 'vue'
import { Handle, Position } from '@vue-flow/core'
import { useGenealogy } from '../stores/genealogy'
import { UNION_KINDS, formatFecha } from '../constants'
import ComparisonStripe from './ComparisonStripe.vue'

const props = defineProps({ id: { type: String, required: true } })
defineEmits(['cycle'])

const store = useGenealogy()
const union = computed(() => store.nodeById(props.id))
const members = computed(() => store.nodeMembership.get(props.id) || [])
const kind = computed(() => UNION_KINDS[union.value?.data.kind] || UNION_KINDS.marriage)
const date = computed(() => {
  const raw = String(union.value?.data.date || '').trim()
  return raw ? formatFecha(raw) : ''
})
const divorceDate = computed(() => union.value?.data.kind === 'marriage'
  ? formatFecha(union.value?.data.divorceDate || '') : '')

function onDblClick() {
  if (!store.editing) return
  const keys = Object.keys(UNION_KINDS)
  const next = keys[(keys.indexOf(union.value.data.kind) + 1) % keys.length]
  store.updateUnionKind(props.id, next)
}

</script>

<template>
  <div
    v-if="union"
    class="unode"
    :style="{ borderColor: kind.color, color: kind.color, ...(members.length ? { outlineColor: members.length === 1 ? members[0].color : 'var(--ink)' } : {}) }"
    :title="`${kind.label}${date ? ' · ' + date : ''}${divorceDate ? ' · ' + t('Divorcio') + ': ' + divorceDate : ''}${store.editing ? ' — ' + t('doble clic para cambiar') : ''}`"
    @dblclick.stop="onDblClick"
  >
    <ComparisonStripe :members="members" />
    <Handle id="sl" type="target" :position="Position.Left" class="h" />
    <Handle id="s2" type="source" :position="Position.Right" class="h" />
    <Handle id="kids" type="source" :position="Position.Bottom" class="h h-kids" />
    <svg viewBox="0 0 24 24" width="13" height="13">
      <path
        d="M12 21s-7-4.6-9.3-8.8C.8 8.6 3 5 6.4 5c2 0 3.6 1 4.6 2.6h2C14 6 15.6 5 17.6 5 21 5 23.2 8.6 21.3 12.2 19 16.4 12 21 12 21z"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
      />
      <path d="M7 12h10M12 9.5v5" stroke="currentColor" stroke-width="1.6" />
    </svg>
    <span v-if="date || divorceDate" class="udate">
      <span v-if="date">{{ date }}</span>
      <span v-if="divorceDate" class="divorce-date">{{ t("Divorcio") }}: {{ divorceDate }}</span>
    </span>
  </div>
</template>

<style scoped>
.unode {
  position: relative;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: var(--card);
  border: 2px solid;
  display: grid;
  place-items: center;
  box-shadow: 0 2px 5px rgba(60, 45, 20, 0.18);
  cursor: pointer;
}
.udate {
  position: absolute;
  top: calc(100% + 1px);
  left: 50%;
  transform: translateX(-50%);
  white-space: nowrap;
  font-size: 10px;
  line-height: 1.3;
  color: var(--ink-secondary);
  background: var(--card);
  padding: 0 4px;
  border-radius: 4px;
  pointer-events: none;
}
.divorce-date { display: block; }
.h {
  width: 8px;
  height: 8px;
  background: currentColor;
  border: none;
}
.h-kids {
  bottom: -4px;
}
</style>
