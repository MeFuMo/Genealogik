<script setup>
import { t } from '../i18n'

defineProps({ selectedPerson: { type: Object, default: null } })
const showAncestors = defineModel('ancestors', { type: Boolean, default: false })
const showDescendants = defineModel('descendants', { type: Boolean, default: false })
</script>

<template>
    <div class="lineage-toolbar" :aria-label="t('Resaltar parentesco')" role="group">
      <span>{{ t('Resaltar parentesco') }}</span>
      <button :disabled="!selectedPerson" :aria-pressed="showAncestors" @click="showAncestors = !showAncestors">
        {{ t('Ascendientes') }}
      </button>
      <button :disabled="!selectedPerson" :aria-pressed="showDescendants" @click="showDescendants = !showDescendants">
        {{ t('Descendientes') }}
      </button>
      <span v-if="!selectedPerson" class="lineage-hint">{{ t('Selecciona una persona') }}</span>
      <span v-else class="lineage-hint">{{ selectedPerson.data.name || t('Sin nombre') }}</span>
    </div>
</template>

<style scoped>
.lineage-toolbar {
  position: absolute;
  top: 12px;
  left: 12px;
  right: 12px;
  z-index: 5;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  width: fit-content;
  max-width: calc(100% - 24px);
  padding: 7px 10px;
  border: 1px solid #d8cdb4;
  border-radius: 10px;
  background: #fffdf6;
  box-shadow: 0 3px 10px rgba(60, 45, 20, .1);
  font-size: 12px;
}
.lineage-toolbar button {
  border: 1px solid #d8cdb4;
  border-radius: 6px;
  background: #faf6ec;
  color: #57534e;
  padding: 5px 8px;
  cursor: pointer;
}
.lineage-toolbar button[aria-pressed='true'] { background: #292524; color: white; outline: 2px solid var(--color-highlight, #005fcc); }
.lineage-toolbar button:disabled { opacity: .5; cursor: default; }
.lineage-hint { color: #78716c; max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

</style>
