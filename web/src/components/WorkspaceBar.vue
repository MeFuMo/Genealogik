<script setup>
import { t } from "../i18n"
import { ref } from 'vue'
import { useGenealogy } from '../stores/genealogy'
import AppearanceSettings from './AppearanceSettings.vue'
import TreeExport from './TreeExport.vue'
import TreeImport from './TreeImport.vue'
import HelpMenu from './HelpMenu.vue'
import LanguageSwitcher from './LanguageSwitcher.vue'

const store = useGenealogy()
const creating = ref(false)
const newName = ref('')

async function changeWorkspace(event) {
  try {
    await store.load(event.target.value)
  } catch (err) {
    alert(t("No se pudo cambiar de árbol: ") + err.message)
  } finally {
    event.target.value = store.current
  }
}

async function retrySave() {
  try { await store.save() } catch { /* El estado muestra el error. */ }
}

async function create() {
  const name = newName.value.trim()
  if (!name) return
  try {
    await store.createWorkspace(name)
    creating.value = false
    newName.value = ''
  } catch (err) {
    alert(t("No se pudo crear el árbol: ") + err.message)
  }
}

async function remove() {
  const ws = store.workspaces.find((w) => w.slug === store.current)
  if (!ws) return
  if (!confirm(t('¿Mover "{name}" a la papelera? Podrás recuperarla de data/_trash/', { name: ws.name }))) return
  try {
    await store.deleteWorkspace(ws.slug)
  } catch (err) {
    alert(t("No se pudo completar el borrado: ") + err.message)
  }
}

</script>

<template>
  <nav class="bar" :inert="store.restoringHistory || undefined">
    <span class="logo">🌳 Genealogik</span>
    <HelpMenu />
    <LanguageSwitcher />
    <AppearanceSettings />
    <TreeImport />

    <template v-if="store.current">
      <TreeExport />
      <button class="ghost" :disabled="!store.canUndo" :title="t('Deshacer') + ' (Ctrl+Z)'" @click="store.undo">↶ {{ t('Deshacer') }}</button>
      <button class="ghost" :disabled="!store.canRedo" :title="t('Rehacer') + ' (Ctrl+Y / Ctrl+Shift+Z)'" @click="store.redo">↷ {{ t('Rehacer') }}</button>
      <select :value="store.current" :disabled="store.switching" @change="changeWorkspace">
        <option v-for="w in store.workspaces" :key="w.slug" :value="w.slug">{{ w.name }}</option>
      </select>
      <button class="ghost" :disabled="!store.editing" :title="t('Nuevo espacio')" @click="creating = !creating">＋</button>
      <button class="ghost danger" :disabled="!store.editing" :title="t('Mover este espacio a la papelera')" @click="remove">🗑</button>

      <form v-if="creating && store.editing" class="new-ws" @submit.prevent="create">
        <input v-model="newName" :placeholder="t('Apellido × Apellido')" autofocus />
        <button type="submit">{{ t("Crear") }}</button>
      </form>

      <span class="status" :style="store.saveError ? { color: 'var(--danger)' } : {}" role="status">
        {{ store.saveError || (store.saving ? t('Guardando…') : store.dirty ? t('Cambios pendientes…') : t('Guardado ✓')) }}
        <button v-if="store.saveError" @click="retrySave">{{ t("Reintentar") }}</button>
      </span>
    </template>
  </nav>
</template>

<style scoped>
.bar {
  min-height: 52px;
  flex-shrink: 0;
  background: var(--bar);
  border-bottom: 1px solid var(--line);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  padding: 8px 16px;
}
.logo {
  white-space: nowrap;
  font-family: Georgia, serif;
  font-weight: bold;
  color: var(--ink);
  margin-right: 8px;
}
select {
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 6px 10px;
  background: var(--card);
  font-size: 13.5px;
  max-width: 320px;
}
.ghost {
  border: none;
  background: none;
  font-size: 15px;
  cursor: pointer;
  color: var(--ink-soft);
}
.ghost:hover {
  color: var(--ink);
}
.danger:hover {
  color: var(--danger);
}
.new-ws {
  display: flex;
  gap: 6px;
}
.new-ws input {
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 6px 10px;
  width: 200px;
}
.new-ws button {
  border: none;
  background: var(--ink-secondary);
  color: var(--card);
  border-radius: 8px;
  padding: 6px 14px;
  cursor: pointer;
}
.status {
  margin-left: auto;
  font-size: 12px;
  color: var(--ink-muted);
}
</style>
