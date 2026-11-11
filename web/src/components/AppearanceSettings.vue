<script setup>
import { ref } from 'vue'
import { t } from '../i18n'
import { colors, colorFields, palettes, setColor, applyPalette } from '../appearance'

const dialog = ref(null)
const open = ref(false)
function show() { dialog.value.showModal(); open.value = true }
</script>

<template>
  <button class="appearance-open toggle-control" :aria-expanded="open" @click="show">{{ t('Colores') }}</button>
  <dialog ref="dialog" class="appearance-dialog" :aria-label="t('Colores y accesibilidad')" @close="open = false" @cancel="open = false">
    <header>
      <h2>{{ t('Colores y accesibilidad') }}</h2>
      <button :aria-label="t('Cerrar')" @click="dialog.close()">✕</button>
    </header>
    <p>{{ t('Elige una paleta o ajusta cada color. Los cambios se aplican al instante.') }}</p>
    <div class="presets">
      <button v-for="(palette, key) in palettes" :key="key" :data-palette="key" @click="applyPalette(key)">{{ t(palette.label) }}</button>
    </div>
    <p>{{ t('Para distinguir los vínculos también se conservan los tipos de línea. La persona seleccionada tiene un contorno doble.') }}</p>
    <div class="color-fields">
      <label v-for="(label, key) in colorFields" :key="key">
        {{ t(label) }}
        <input type="color" :name="key" :value="colors[key]" @input="setColor(key, $event.target.value)" />
      </label>
    </div>
    <p class="preference-note">{{ t('Preferencias de este navegador; no cambian los datos del árbol.') }}</p>
    <button class="done" @click="dialog.close()">{{ t('Listo') }}</button>
  </dialog>
</template>

<style scoped>
.appearance-open, button { padding: 6px 10px; border: 1px solid #d8cdb4; border-radius: 7px; background: #fffdf6; color: #292524; cursor: pointer; }
.appearance-dialog { width: 480px; max-width: calc(100vw - 32px); max-height: calc(100vh - 32px); overflow: auto; border: 1px solid #d8cdb4; border-radius: 12px; padding: 20px; background: #fffdf6; color: #292524; }
.appearance-dialog::backdrop { background: rgb(0 0 0 / .45); }
header { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
h2 { margin: 0; font-size: 18px; }
p { font-size: 13px; line-height: 1.5; }
.presets { display: flex; flex-wrap: wrap; gap: 6px; }
.color-fields { display: grid; gap: 8px; }
label { display: flex; align-items: center; justify-content: space-between; gap: 15px; font-size: 13px; }
input[type='color'] { width: 54px; height: 32px; padding: 2px; border: 1px solid #78716c; background: white; cursor: pointer; }
.preference-note { color: #57534e; }
.done { margin-top: 4px; }
</style>
