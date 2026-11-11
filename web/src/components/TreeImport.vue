<script setup>
import { ref } from 'vue'
import { t } from '../i18n'
import { useGenealogy } from '../stores/genealogy'
import { previewImport } from '../api'

const store = useGenealogy()
const dialog = ref(null), input = ref(null), file = ref(null), preview = ref(null)
const target = ref(''), name = ref(''), error = ref(''), busy = ref(false), imported = ref(false)
function show() {
  file.value = null; preview.value = null; target.value = ''; name.value = ''; error.value = ''; imported.value = false
  if (input.value) input.value.value = ''
  dialog.value.showModal()
}
function choose(event) {
  file.value = event.target.files[0] || null
  preview.value = null; error.value = ''; imported.value = false
}
async function analyze() {
  if (!file.value || busy.value) return
  busy.value = true; error.value = ''
  try {
    preview.value = await previewImport(file.value)
    name.value = preview.value.name.slice(0, 200)
  } catch (err) { error.value = err.message }
  finally { busy.value = false }
}
async function confirm() {
  if (!preview.value || busy.value || imported.value) return
  busy.value = true; error.value = ''
  try {
    const result = await store.importWorkspace(file.value, target.value, name.value.trim())
    if (!result) return
    imported.value = true
    if (result.openError) error.value = t('El árbol se ha importado, pero no se ha podido abrir. Recarga la aplicación.') + ' ' + result.openError
    else dialog.value.close()
  } catch (err) { error.value = err.message }
  finally { busy.value = false }
}
</script>

<template>
  <button class="import-tree" :disabled="!store.editing || store.switching" @click="show">{{ t('Importar árbol') }}</button>
  <dialog ref="dialog" class="tree-import-dialog" :aria-label="t('Importar árbol')" @cancel="busy && $event.preventDefault()">
    <form @submit.prevent="preview ? confirm() : analyze()">
      <h2>{{ t('Importar árbol') }}</h2>
      <p>{{ t('Elige un GEDCOM, GEDZIP o un HTML/ZIP exportado por Genealogik.') }}</p>
      <label>{{ t('Archivo') }}<input ref="input" name="file" type="file" accept=".ged,.gdz,.zip,.html,.htm" :disabled="busy || imported" @change="choose"></label>
      <template v-if="preview">
        <p class="summary" role="status">{{ preview.format }} · {{ t('{people} personas · {unions} uniones · {files} adjuntos', preview) }}</p>
        <ul v-if="preview.warnings.length" class="notices"><li v-for="notice in preview.warnings" :key="notice">{{ t(notice) }}</li></ul>
        <label>{{ t('Destino') }}
          <select v-model="target" name="target" :disabled="busy || imported">
            <option value="">{{ t('Nuevo árbol') }}</option>
            <optgroup v-if="store.workspaces.length" :label="t('Árbol existente')"><option v-for="workspace in store.workspaces" :key="workspace.slug" :value="workspace.slug">{{ workspace.name }}</option></optgroup>
          </select>
        </label>
        <label v-if="!target">{{ t('Nombre del árbol') }}<input v-model="name" name="name" required maxlength="200" :disabled="busy || imported"></label>
        <p v-if="target">{{ t('Se añadirán nuevas tarjetas y relaciones a la derecha del árbol existente. No se reemplazan ni se fusionan personas automáticamente.') }}</p>
      </template>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <footer>
        <button type="button" :disabled="busy" @click="dialog.close()">{{ imported ? t('Cerrar') : t('Cancelar') }}</button>
        <button v-if="!imported" type="submit" :disabled="busy || !file || preview && !target && !name.trim()">{{ busy ? (preview ? t('Importando…') : t('Analizando…')) : (preview ? t('Importar') : t('Analizar archivo')) }}</button>
      </footer>
    </form>
  </dialog>
</template>

<style scoped>
dialog{width:min(560px,94vw);max-height:calc(100vh - 32px);overflow:auto;border:1px solid var(--line);border-radius:12px;background:var(--card);color:var(--ink);padding:24px}dialog::backdrop{background:#0008}h2{margin-top:0}p,li{line-height:1.5}label{display:flex;flex-direction:column;gap:6px;margin:16px 0}input,select{font:inherit;color:inherit;background:var(--input);padding:8px;border:1px solid var(--line);border-radius:6px;max-width:100%}footer{display:flex;justify-content:flex-end;gap:10px;margin-top:24px}button{cursor:pointer;padding:7px 12px;border:1px solid var(--line);border-radius:7px;background:var(--card);color:var(--ink)}button:disabled{opacity:.5;cursor:default}.error{color:var(--danger)}.summary{font-weight:600}.notices{padding:12px 12px 12px 30px;background:var(--edit-surface);border:1px solid var(--edit-border);border-radius:7px}
</style>
