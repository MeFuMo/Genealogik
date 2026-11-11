<script setup>
import { computed, ref } from 'vue'
import { t, locale, messages } from '../i18n'
import { useGenealogy } from '../stores/genealogy'
import { exportHtml } from '../api'

const store = useGenealogy()
const dialog = ref(null), scope = ref('all'), root = ref(''), notes = ref(true), media = ref(false)
const busy = ref(false), error = ref('')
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
    const { blob, filename } = await exportHtml(store.current, {
      scope: scope.value, root: root.value || null, include_notes: notes.value, include_media: media.value,
      labels: { ...messages[locale.value], locale: locale.value },
    })
    const url = URL.createObjectURL(blob), link = document.createElement('a')
    link.href = url; link.download = filename; link.click()
    setTimeout(() => URL.revokeObjectURL(url), 10000)
    dialog.value.close()
  } catch (err) { error.value = err.message }
  finally { busy.value = false }
}
</script>

<template>
  <button class="ghost" @click="show">{{ t('Exportar HTML') }}</button>
  <dialog ref="dialog" @cancel="busy && $event.preventDefault()">
    <form @submit.prevent="download">
      <h2>{{ t('Exportar HTML') }}</h2>
      <p>{{ t('Un árbol navegable que se abre en el navegador sin Genealogik.') }}</p>
      <label>{{ t('Contenido') }}
        <select v-model="scope" :disabled="busy">
          <option value="all">{{ t('Árbol completo') }}</option>
          <option value="ancestors">{{ t('Ascendientes de una persona') }}</option>
          <option value="descendants">{{ t('Descendientes de una persona') }}</option>
          <option value="both">{{ t('Ascendientes y descendientes de una persona') }}</option>
        </select>
      </label>
      <label v-if="scope !== 'all'">{{ t('Persona') }}
        <select v-model="root" :disabled="busy" required>
          <option v-for="person in people" :key="person.id" :value="person.id">{{ person.data.name || t('Sin nombre') }} · {{ person.id }}</option>
        </select>
      </label>
      <label class="check"><input v-model="notes" type="checkbox" :disabled="busy">{{ t('Incluir notas') }}</label>
      <label class="check"><input v-model="media" type="checkbox" :disabled="busy">{{ t('Incluir fotos y documentos (ZIP)') }}</label>
      <p>{{ media ? t('Descomprime el ZIP y abre index.html. Incluye solo los adjuntos de las tarjetas exportadas.') : t('Se descarga un único archivo HTML sin adjuntos.') }}</p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <footer><button type="button" :disabled="busy" @click="dialog.close()">{{ t('Cancelar') }}</button><button type="submit" :disabled="busy || scope !== 'all' && !root">{{ busy ? t('Exportando…') : t('Descargar') }}</button></footer>
    </form>
  </dialog>
</template>

<style scoped>
dialog{width:min(530px,94vw);border:1px solid var(--line);border-radius:12px;background:var(--card);color:var(--ink);padding:24px}dialog::backdrop{background:#0008}h2{margin-top:0}p{line-height:1.5}label{display:flex;flex-direction:column;gap:6px;margin:16px 0}select{font:inherit;color:inherit;background:var(--card);padding:8px;border:1px solid var(--line);border-radius:6px;max-width:100%}.check{flex-direction:row;align-items:center}footer{display:flex;justify-content:flex-end;gap:10px;margin-top:24px}button{cursor:pointer;padding:7px 12px;border:1px solid var(--line);border-radius:7px;background:var(--card);color:var(--ink)}button:disabled{opacity:.5;cursor:default}.error{color:var(--danger)}
</style>
