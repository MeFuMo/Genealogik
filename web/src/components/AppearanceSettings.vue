<script setup>
import { ref } from 'vue'
import { t } from '../i18n'
import { displayColors, colorFields, palettes, setColor, applyPalette, colorBlindMode, captureAppearance, restoreAppearance } from '../appearance'
import { theme, setTheme } from '../theme'
import { useGenealogy } from '../stores/genealogy'
import { downloadDataBackup } from '../api'

const dialog = ref(null)
const open = ref(false)
let snapshot = null
const preferenceKeys = ['genealogik.colors', 'genealogik.customColors', 'genealogik.colorBlindMode', 'genealogik.theme']
function show() {
  const storage = {}
  try { for (const key of preferenceKeys) storage[key] = localStorage.getItem(key) } catch { /* Opcional. */ }
  snapshot = { appearance: captureAppearance(), theme: theme.value, comparison: store.captureComparisonColors(), storage }
  dialog.value.showModal()
  open.value = true
}
function finish(accept) {
  if (!accept && snapshot) {
    restoreAppearance(snapshot.appearance)
    setTheme(snapshot.theme)
    store.restoreComparisonColors(snapshot.comparison)
    try {
      for (const [key, value] of Object.entries(snapshot.storage)) {
        if (value === null) localStorage.removeItem(key)
        else localStorage.setItem(key, value)
      }
    } catch { /* Opcional. */ }
  }
  snapshot = null
  open.value = false
  dialog.value.close()
}
function onClose() { if (!dialog.value.open && snapshot) finish(false) }
const store = useGenealogy()
const exporting = ref(false)
const exportError = ref('')
async function exportData() {
  if (exporting.value) return
  exporting.value = true
  exportError.value = ''
  try {
    await store.flush()
    const blob = await downloadDataBackup()
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'genealogik-data.zip'
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
  } catch (error) {
    exportError.value = error.message
  } finally {
    exporting.value = false
  }
}
</script>

<template>
  <button class="appearance-open toggle-control" :aria-expanded="open" @click="show">{{ t('Preferencias') }}</button>
  <dialog ref="dialog" class="appearance-dialog" :aria-label="t('Preferencias')" @close="onClose" @cancel.prevent="finish(false)">
    <header>
      <h2>{{ t('Preferencias') }}</h2>
      <button :aria-label="t('Cerrar')" @click="finish(false)">✕</button>
    </header>
    <h3>{{ t('Tema') }}</h3>
    <label>{{ t('Aspecto de la aplicación') }}
      <select name="theme" :value="theme" @change="setTheme($event.target.value)">
        <option value="light">{{ t('Claro') }}</option>
        <option value="dark">{{ t('Oscuro') }}</option>
        <option value="system">{{ t('Según el sistema') }}</option>
      </select>
    </label>
    <p>{{ t('Incluye el lienzo, las tarjetas y el minimapa. Los colores personalizados se conservan.') }}</p>
    <h3>{{ t('Modo daltónico') }}</h3>
    <label><span>{{ t('Mostrar distintivos de comparación además de los colores') }}</span><input v-model="colorBlindMode" type="checkbox" name="colorBlindMode" /></label>
    <h3>{{ t('Colores') }}</h3>
    <p>{{ t('Elige una paleta o ajusta cada color. Los cambios se aplican al instante.') }}</p>
    <div class="presets">
      <button v-for="(palette, key) in palettes" :key="key" :data-palette="key" @click="applyPalette(key)">{{ t(palette.label) }}</button>
    </div>
    <h3>{{ t('Colores de las comparaciones activas') }}</h3>
    <p v-if="!store.comparisons.length">{{ t('Activa ascendientes o descendientes en una tarjeta para comparar ramas.') }}</p>
    <div class="color-fields">
      <label v-for="entry in store.comparisons" :key="entry.personId">
        <span><span v-if="colorBlindMode">{{ entry.code }} · </span>{{ store.personById(entry.personId)?.data.name || t('Sin nombre') }}</span>
        <input type="color" :value="entry.color" :name="'comparison-' + entry.code" @input="store.setComparisonColor(entry.personId, $event.target.value)" />
      </label>
    </div>
    <p>{{ t('Para distinguir los vínculos también se conservan los tipos de línea. La persona seleccionada tiene un contorno doble.') }}</p>
    <div class="color-fields">
      <label v-for="(label, key) in colorFields" :key="key">
        {{ t(label) }}
        <input type="color" :name="key" :value="displayColors[key]" @input="setColor(key, $event.target.value)" />
      </label>
    </div>
    <p class="preference-note">{{ t('Preferencias de este navegador; no cambian los datos del árbol.') }}</p>
    <section class="backup-section">
      <h3>{{ t('Copia de seguridad') }}</h3>
      <p>{{ t('Exporta toda la carpeta data: árboles, fotos, documentos y papelera.') }}</p>
      <button class="export-data" :disabled="exporting" @click="exportData">{{ exporting ? t('Preparando ZIP…') : t('Exportar data en ZIP') }}</button>
      <p v-if="exportError" role="alert">{{ t('No se pudo exportar la copia.') }} {{ exportError }}</p>
    </section>
    <footer>
      <button class="cancel" @click="finish(false)">{{ t('Cancelar') }}</button>
      <button class="done" @click="finish(true)">{{ t('Aceptar') }}</button>
    </footer>
  </dialog>
</template>

<style scoped>
.appearance-open, button { padding: 6px 10px; border: 1px solid var(--line); border-radius: 7px; background: var(--card); color: var(--ink); cursor: pointer; }
.appearance-dialog { width: 480px; max-width: calc(100vw - 32px); max-height: calc(100vh - 32px); overflow: auto; border: 1px solid var(--line); border-radius: 12px; padding: 20px; background: var(--card); color: var(--ink); }
.appearance-dialog::backdrop { background: rgb(0 0 0 / .45); }
header { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
h2 { margin: 0; font-size: 18px; }
h3 { font-size: 14px; margin: 18px 0 8px; }
p { font-size: 13px; line-height: 1.5; }
.presets { display: flex; flex-wrap: wrap; gap: 6px; }
.color-fields { display: grid; gap: 8px; }
label { display: flex; align-items: center; justify-content: space-between; gap: 15px; font-size: 13px; }
input[type='color'] { width: 54px; height: 32px; padding: 2px; border: 1px solid var(--ink-soft); background: var(--input); cursor: pointer; }
.preference-note { color: var(--ink-secondary); }
.backup-section { margin: 24px 0 36px; padding: 16px; border: 1px solid var(--line); border-radius: 9px; background: var(--input); }
.backup-section h3 { margin-top: 0; }
.export-data { display: block; width: 100%; }
footer { display: flex; justify-content: flex-end; gap: 10px; padding-top: 20px; border-top: 1px solid var(--line); }
.done { background: var(--active-bg); color: var(--active-ink); }
</style>
