<script setup>
import { computed, ref, watch } from 'vue'
import { t, locale, messages } from '../i18n'
import { useGenealogy } from '../stores/genealogy'
import { exportHtml, exportGedcom } from '../api'

const store = useGenealogy()
const dialog = ref(null), scope = ref('all'), root = ref(''), notes = ref(true), media = ref(false)
const busy = ref(false), error = ref('')
const format = ref('html')
watch(format, value => { if (value === '5.5.1') media.value = false })
const description = computed(() => {
  if (format.value === '5.5.1') return t('GEDCOM 5.5.1: datos genealógicos sin fotos ni documentos.')
  if (format.value === '7.0') return media.value
    ? t('GEDZIP: GEDCOM 7 con los adjuntos de las tarjetas exportadas.')
    : t('GEDCOM 7: datos genealógicos sin adjuntos.')
  return media.value ? t('Descomprime el ZIP y abre index.html. Incluye solo los adjuntos de las tarjetas exportadas.') : t('Se descarga un único archivo HTML sin adjuntos.')
})
const people = computed(() => store.nodes.filter(n => n.type === 'person').slice().sort((a, b) => (a.data.name || '').localeCompare(b.data.name || '')))
function show() {
  scope.value = 'all'
  root.value = store.nodes.find(n => n.type === 'person' && n.selected)?.id || people.value[0]?.id || ''
  error.value = ''
  dialog.value.showModal()
}
async function download() {
  busy.value = true
  error.value = ''
  try {
    await store.flush()
    const options = {
      scope: scope.value, root: root.value || null, include_notes: notes.value, include_media: media.value,
      labels: { ...messages[locale.value], locale: locale.value },
    }
    const { blob, filename } = format.value === 'html'
      ? await exportHtml(store.current, options)
      : await exportGedcom(store.current, { ...options, version: format.value })
    const url = URL.createObjectURL(blob), link = document.createElement('a')
    link.href = url; link.download = filename; link.click()
    setTimeout(() => URL.revokeObjectURL(url), 10000)
    dialog.value.close()
  } catch (err) { error.value = err.message }
  finally { busy.value = false }
}
</script>

<template>
  <button class="ghost export-tree" @click="show">{{ t('Exportar árbol') }}</button>
  <dialog ref="dialog" class="tree-export-dialog" :aria-label="t('Exportar árbol')" @cancel="busy && $event.preventDefault()">
    <form @submit.prevent="download">
      <h2>{{ t('Exportar árbol') }}</h2>
      <label>{{ t('Formato') }}
        <select v-model="format" name="format" :disabled="busy">
          <option value="html">{{ t('HTML navegable') }}</option>
          <option value="5.5.1">GEDCOM 5.5.1 (.ged)</option>
          <option value="7.0">GEDCOM 7 (.ged / .gdz)</option>
        </select>
      </label>
      <p v-if="format === 'html'">{{ t('Un árbol navegable que se abre en el navegador sin Genealogik.') }}</p>
      <p v-else>{{ t('Para importar el árbol en otros programas de genealogía. No incluye posiciones ni colores del lienzo.') }}</p>
      <label>{{ t('Contenido') }}
        <select v-model="scope" name="scope" :disabled="busy">
          <option value="all">{{ t('Árbol completo') }}</option>
          <option value="ancestors">{{ t('Ascendientes de una persona') }}</option>
          <option value="descendants">{{ t('Descendientes de una persona') }}</option>
          <option value="both">{{ t('Ascendientes y descendientes de una persona') }}</option>
        </select>
      </label>
      <label v-if="scope !== 'all'">{{ t('Persona') }}
        <select v-model="root" name="root" :disabled="busy" required>
          <option v-for="person in people" :key="person.id" :value="person.id">{{ person.data.name || t('Sin nombre') }} · {{ person.id }}</option>
        </select>
      </label>
      <label class="check"><input v-model="notes" name="notes" type="checkbox" :disabled="busy">{{ t('Incluir notas') }}</label>
      <label v-if="format !== '5.5.1'" class="check"><input v-model="media" name="media" type="checkbox" :disabled="busy">{{ format === '7.0' ? t('Incluir fotos y documentos (GEDZIP)') : t('Incluir fotos y documentos (ZIP)') }}</label>
      <p role="status">{{ description }}</p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <footer><button type="button" :disabled="busy" @click="dialog.close()">{{ t('Cancelar') }}</button><button type="submit" :disabled="busy || scope !== 'all' && !root">{{ busy ? t('Exportando…') : t('Descargar') }}</button></footer>
    </form>
  </dialog>
</template>

<style scoped>
dialog{width:min(530px,94vw);border:1px solid var(--line);border-radius:12px;background:var(--card);color:var(--ink);padding:24px}dialog::backdrop{background:#0008}h2{margin-top:0}p{line-height:1.5}label{display:flex;flex-direction:column;gap:6px;margin:16px 0}select{font:inherit;color:inherit;background:var(--card);padding:8px;border:1px solid var(--line);border-radius:6px;max-width:100%}.check{flex-direction:row;align-items:center}footer{display:flex;justify-content:flex-end;gap:10px;margin-top:24px}button{cursor:pointer;padding:7px 12px;border:1px solid var(--line);border-radius:7px;background:var(--card);color:var(--ink)}button:disabled{opacity:.5;cursor:default}.error{color:var(--danger)}
</style>
