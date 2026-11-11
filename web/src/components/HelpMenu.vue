<script setup>
import { ref } from 'vue'
import { t } from '../i18n'

const menu = ref(null)
const editingSteps = [
  ['Doble clic en el lienzo', 'crea una tarjeta.'],
  ['Elige una tarjeta', 'para editar los datos individuales.'],
  ['Haz clic y arrastra desde el lateral de una tarjeta a otra', 'para crear una relación.'],
  ['Haz clic en una relación', 'para editar sus datos.'],
  ['Arrastra desde el lateral a un espacio vacío', 'para crear una situación monoparental.'],
  ['Conecta la parte inferior de una relación', 'con la parte superior de las tarjetas de sus descendientes.'],
  ['Haz clic en la relación de descendencia', 'para añadir datos.'],
  ['Haz clic y arrastra en el lienzo', 'para desplazarte por él.'],
  ['Mantén pulsado Mayúsculas', 'y haz clic y arrastra el ratón para selección múltiple.'],
  ['Mantén pulsado Control (Ctrl) y haz clic', 'para seleccionar varias tarjetas y elementos.'],
  ['Pulsa Supr (Del en inglés)', 'para eliminar lo que tengas seleccionado.'],
]
const consultationSteps = [
  ['Haz clic y arrastra en el lienzo o en el minimapa inferior', 'para desplazarte por él.'],
  ['Botón ▾ en una tarjeta', 'expande miniaturas, documentos y notas.'],
]

function close() {
  menu.value.open = false
  menu.value.querySelector('summary').focus()
}
</script>

<template>
  <details ref="menu" class="help-menu" @keydown.esc.stop.prevent="close">
    <summary :aria-label="t('Ayuda')" :title="t('Ayuda')">?</summary>
    <section class="help-panel" :aria-label="t('Cómo se usa Genealogik')">
      <h2>{{ t('Cómo se usa Genealogik') }}</h2>
      <p>{{ t('El botón del candado en los controles de abajo a la izquierda cambia entre los modos') }} <strong>{{ t('Consulta') }}</strong> {{ t('y') }} <strong>{{ t('Edición') }}</strong>.</p>
      <h3>{{ t('Modo edición') }} <span>[{{ t('Se permite editar y añadir toda la información y posicionar tarjetas') }}]</span></h3>
      <ul>
        <li v-for="[action, description] in editingSteps" :key="action"><strong>{{ t(action) }}</strong> {{ t(description) }}</li>
      </ul>
      <h3>{{ t('Modo consulta') }} <span>[{{ t('Se bloquea la edición de tarjetas y relaciones, y la información del lienzo') }}]</span></h3>
      <ul>
        <li v-for="[action, description] in consultationSteps" :key="action"><strong>{{ t(action) }}</strong> {{ t(description) }}</li>
      </ul>
    </section>
  </details>
</template>

<style scoped>
.help-menu { flex: 0 0 auto; }
summary { display: grid; place-items: center; width: 30px; height: 30px; border: 1px solid #78716c; border-radius: 50%; background: #fffdf6; color: #292524; font-weight: bold; cursor: pointer; list-style: none; }
summary::-webkit-details-marker { display: none; }
summary:focus-visible { outline: 3px solid #005fcc; outline-offset: 3px; }
.help-menu[open] summary { background: #292524; color: white; }
.help-panel { position: fixed; top: 60px; left: 16px; z-index: 50; width: 490px; max-width: calc(100vw - 32px); max-height: calc(100dvh - 80px); overflow: auto; padding: 18px 20px; border: 1px solid #c9bda2; border-radius: 10px; background: #fffdf6; color: #292524; box-shadow: 0 8px 24px rgb(0 0 0 / .18); }
h2 { margin: 0 0 12px; font-size: 16px; }
h3 { margin: 18px 0 10px; font-size: 14px; }
h3 span { font-size: 12px; font-weight: normal; line-height: 1.5; }
p { font-size: 13px; line-height: 1.5; }
ul { margin: 0; padding-left: 20px; }
li { font-size: 13px; line-height: 1.55; margin-bottom: 10px; }
li:last-child { margin-bottom: 0; }
</style>
