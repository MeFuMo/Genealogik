<script setup>
import { t } from "../i18n"
import { computed, ref } from 'vue'
import { Handle, Position } from '@vue-flow/core'
import { useGenealogy } from '../stores/genealogy'
import { GENDERS, mediaIcon, mediaName, formatFecha } from '../constants'
import ComparisonStripe from './ComparisonStripe.vue'

const props = defineProps({ id: { type: String, required: true } })
const store = useGenealogy()
const expanded = ref(false)

const person = computed(() => store.personById(props.id))
const origin = computed(() => store.comparisons.find(entry => entry.personId === props.id))
const members = computed(() => store.nodeMembership.get(props.id) || [])
const outlineColor = computed(() => origin.value?.color || (members.value.length === 1 ? members.value[0].color : '#292524'))
const genderColor = computed(() => GENDERS[person.value?.data.gender]?.color || GENDERS.x.color)
const hasExtras = computed(
  () => person.value && (person.value.data.images.length || person.value.data.docs.length || person.value.data.notes.trim()),
)

function fecha(field) {
  const f = person.value?.data[field]
  if (!f?.date) return ''
  return formatFecha(f.date) + (f.doubtful ? '?' : '')
}
const span = computed(() => `${fecha('birth') || '?'} – ${fecha('death') || '?'}`)

/** Nombre de documento recortado conservando la extensión. */
function short(n) {
  const ext = n.match(/\.\w+$/)?.[0] || ''
  return n.length > 14 ? n.slice(0, 10) + '…' + ext : n
}

</script>

<template>
  <div v-if="person" class="pcard" :class="{ expanded }" :style="members.length ? { outlineColor } : undefined">
    <ComparisonStripe :members="members" />
    <Handle id="t" type="target" :position="Position.Top" class="h-top" />
    <Handle id="l" type="target" :position="Position.Left" class="h-side" />
    <Handle id="r" type="source" :position="Position.Right" class="h-side" />

    <div class="bar" :title="GENDERS[person.data.gender]?.label || GENDERS.x.label" :style="{ background: genderColor }" />
    <div class="head" @dblclick="expanded = !expanded">
      <div class="name" :title="person.data.name">{{ person.data.name || t('Sin nombre') }}</div>
      <div v-if="person.data.subtitle" class="subtitle">{{ person.data.subtitle }}</div>
      <div v-if="person.data.oficio" class="subtitle oficio" :title="person.data.oficio">{{ person.data.oficio }}</div>
    </div>
    <div class="dates">{{ span }}</div>
    <div class="lineage-toggles nodrag nopan" :style="origin ? { '--color-highlight': origin.color } : undefined" @click.stop @dblclick.stop>
      <button class="toggle-control" data-direction="ancestors" :aria-label="t('Ascendientes')" :title="t('Ascendientes')" :aria-pressed="!!origin?.ancestors" @click="store.toggleComparison(id, 'ancestors')">↑</button>
      <button class="toggle-control" data-direction="descendants" :aria-label="t('Descendientes')" :title="t('Descendientes')" :aria-pressed="!!origin?.descendants" @click="store.toggleComparison(id, 'descendants')">↓</button>
    </div>

    <button v-if="hasExtras" class="expand" :title="expanded ? t('Contraer') : t('Expandir')" @click.stop="expanded = !expanded">
      {{ expanded ? '▴' : '▾' }}
    </button>

    <div v-if="expanded" class="body" @click.stop>
      <div v-if="person.data.images.length" class="thumbs">
        <img
          v-for="(img, i) in person.data.images.slice(0, 4)"
          :key="img"
          :src="img"
          alt=""
          @click.stop="store.openImages(person.id, i)"
        />
        <span v-if="person.data.images.length > 4" class="more">+{{ person.data.images.length - 4 }}</span>
      </div>
      <div class="actions">
        <button v-if="person.data.images.length" @click.stop="store.openImages(person.id)">🖼 {{ t("Galería") }} ({{ person.data.images.length }})</button>
        <span v-for="doc in person.data.docs.slice(0, 3)" :key="doc">
          <button class="doclink" :title="mediaName(doc)" @click.stop="store.openDoc(doc)">
            {{ mediaIcon(doc) }} {{ short(mediaName(doc)) }}
          </button>
        </span>
        <span v-if="person.data.docs.length > 3" class="more">+{{ person.data.docs.length - 3 }} docs</span>
        <button v-if="store.editing" class="edit" @click.stop="store.drawerPersonId = person.id">✏ {{ t("Editar") }}</button>
      </div>
      <p v-if="person.data.notes.trim()" class="notes">{{ person.data.notes.slice(0, 120) }}{{ person.data.notes.length > 120 ? '…' : '' }}</p>
    </div>
  </div>
</template>

<style scoped>
.pcard {
  position: relative;
  width: 220px;
  background: #fffdf6;
  border: 1px solid #c9bda2;
  border-radius: 10px;
  box-shadow: 0 2px 6px rgba(60, 45, 20, 0.12);
  overflow: visible;
}
.lineage-toggles { display: flex; gap: 4px; padding: 0 10px 7px 14px; }
.lineage-toggles button { width: 28px; height: 24px; padding: 0; border: 1px solid #d8cdb4; border-radius: 5px; background: #fffdf6; color: #292524; font-size: 16px; cursor: pointer; }

.bar {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 5px;
  border-radius: 10px 0 0 10px;
}

.head {
  padding: 8px 10px 2px 14px;
  cursor: default;
}
.name {
  font-family: Georgia, serif;
  font-size: 15px;
  font-weight: bold;
  color: #292524;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.subtitle {
  font-size: 11.5px;
  color: #78716c;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.oficio {
  font-style: italic;
  color: #a8a29e;
}
.dates {
  padding: 0 10px 8px 14px;
  font-size: 12px;
  color: #a8a29e;
  font-variant-numeric: tabular-nums;
}

.expand {
  position: absolute;
  right: 6px;
  top: 8px;
  border: none;
  background: none;
  cursor: pointer;
  color: #a8a29e;
  font-size: 12px;
  padding: 2px 4px;
}
.expand:hover {
  color: #57534e;
}

.body {
  border-top: 1px dashed #ddd3bd;
  padding: 8px 10px 10px 14px;
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.thumbs {
  display: flex;
  gap: 4px;
  align-items: center;
}
.thumbs img {
  width: 42px;
  height: 42px;
  object-fit: cover;
  border-radius: 6px;
  border: 1px solid #d8cdb4;
  cursor: zoom-in;
}
.more {
  font-size: 11px;
  color: #a8a29e;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  align-items: center;
}
.actions button {
  border: 1px solid #d8cdb4;
  background: #faf6ec;
  border-radius: 7px;
  font-size: 11.5px;
  padding: 3px 8px;
  cursor: pointer;
  color: #57534e;
}
.actions button:hover {
  background: #f0e9d8;
}
.edit {
  margin-left: auto;
}
.doclink {
  text-decoration: none;
}
.notes {
  margin: 0;
  font-size: 11.5px;
  color: #78716c;
  font-style: italic;
}

.h-top,
.h-side {
  width: 9px;
  height: 9px;
  background: #b3a685;
  border: 1.5px solid #fffdf6;
}
.h-top:hover,
.h-side:hover {
  background: #8a7f6d;
}
</style>
