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
  ['Usa Deshacer y Rehacer', 'o Ctrl+Z y Ctrl+Y para recuperar o repetir cambios durante la sesión.'],
]
const consultationSteps = [
  ['Haz clic y arrastra en el lienzo o en el minimapa inferior', 'para desplazarte por él.'],
  ['Botón ▾ en una tarjeta', 'expande miniaturas, documentos y notas.'],
  ['Usa +, − y Ajustar vista', 'para cambiar el zoom y ver todo el árbol. El marco del minimapa indica el área visible.'],
]
const commonSections = [
  { title: 'Buscar personas', steps: [
    ['Pulsa Buscar personas', 'para buscar por nombre, apodo u oficio solo en el árbol abierto, sin distinguir mayúsculas ni tildes.'],
    ['Pulsa una coincidencia', 'para centrar su tarjeta. La lista permanece abierta para revisar otros resultados; ciérrala cuando encuentres a la persona.'],
  ] },
  { title: 'Comparación de ramas', steps: [
    ['Abre el desplegable ↑↓ y marca Ascendientes o Descendientes', 'para mostrar sus ascendientes o descendientes. Puedes activar ambos y comparar varias personas, cada una con su color.'],
    ['Consulta las franjas de colores', 'para distinguir las ramas compartidas: los antepasados comunes y sus ascendientes conservan los colores de todas las ramas que pasan por ellos.'],
    ['Pulsa Quitar comparaciones', 'para apagar todos los recorridos, o desactiva los botones de cada tarjeta por separado. La comparación no cambia al seleccionar otra persona.'],
  ] },
  { title: 'Preferencias', steps: [
    ['Elige Claro, Oscuro o Según el sistema', 'para cambiar también el lienzo, las tarjetas y el minimapa. La elección se recuerda en este navegador.'],
    ['Abre Preferencias', 'para elegir una paleta y ajustar los colores. Los distintivos A, B… solo aparecen al activar el modo daltónico.'],
    ['Cambia los colores de las comparaciones activas', 'para asignar un color a cada persona comparada. Estos ajustes no modifican los datos del árbol.'],
  ] },
  { title: 'Copia de seguridad', steps: [
    ['Pulsa Exportar data en ZIP en Preferencias', 'para guardar los cambios pendientes y descargar toda la carpeta data, incluidos árboles, fotos, documentos, copias anteriores y papelera.'],
  ] },
]

function close() {
  menu.value.open = false
  menu.value.querySelector('summary').focus()
}
</script>

<template>
  <details ref="menu" class="help-menu" @keydown.esc.stop.prevent="close">
    <summary class="toggle-control" :aria-label="t('Ayuda')" :title="t('Ayuda')">?</summary>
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
      <p>{{ t('Las siguientes herramientas están disponibles en ambos modos.') }}</p>
      <template v-for="section in commonSections" :key="section.title">
        <h3>{{ t(section.title) }}</h3>
        <ul><li v-for="[action, description] in section.steps" :key="action"><strong>{{ t(action) }}</strong> {{ t(description) }}</li></ul>
      </template>
    </section>
  </details>
</template>

<style scoped>
.help-menu { flex: 0 0 auto; }
summary { display: grid; place-items: center; width: 30px; height: 30px; border: 1px solid var(--ink-soft); border-radius: 50%; background: var(--card); color: var(--ink); font-weight: bold; cursor: pointer; list-style: none; }
summary::-webkit-details-marker { display: none; }
summary:focus-visible { outline: 3px solid var(--focus); outline-offset: 3px; }
.help-panel { position: fixed; top: 60px; left: 16px; z-index: 50; width: 490px; max-width: calc(100vw - 32px); max-height: calc(100dvh - 80px); overflow: auto; padding: 18px 20px; border: 1px solid var(--line-strong); border-radius: 10px; background: var(--card); color: var(--ink); box-shadow: 0 8px 24px rgb(0 0 0 / .18); }
h2 { margin: 0 0 12px; font-size: 16px; }
h3 { margin: 18px 0 10px; font-size: 14px; }
h3 span { font-size: 12px; font-weight: normal; line-height: 1.5; }
p { font-size: 13px; line-height: 1.5; }
ul { margin: 0; padding-left: 20px; }
li { font-size: 13px; line-height: 1.55; margin-bottom: 10px; }
li:last-child { margin-bottom: 0; }
</style>
