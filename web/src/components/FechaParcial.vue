<script setup>
import { t } from "../i18n"
import { ref, watch } from 'vue'

/** Fecha parcial dd/mm/aaaa: cualquier tramo se puede dejar vacío.
 *  Emite formato canónico 'AAAA' | 'AAAA-MM' | 'AAAA-MM-DD' ('' si vacía). */
const props = defineProps({ modelValue: { type: String, default: '' } })
const emit = defineEmits(['update:modelValue'])

const d = ref('')
const m = ref('')
const y = ref('')
const bad = ref(false)
const dEl = ref(null)
const mEl = ref(null)
const yEl = ref(null)

watch(
  () => props.modelValue,
  (v) => {
    const p = String(v || '').split('-')
    y.value = /^\d{4}$/.test(p[0] || '') ? p[0] : ''
    m.value = p[1] || ''
    d.value = p[2] || ''
    bad.value = false
  },
  { immediate: true },
)

function digitos(e, max) {
  e.target.value = e.target.value.replace(/\D/g, '').slice(0, max)
}

/** ¿El estado actual es emitible? (año completo + coherencia día→mes) */
function valida() {
  if (!d.value && !m.value && !y.value) return ''
  if (!/^\d{4}$/.test(y.value)) return false
  if (m.value && !/^(0[1-9]|1[0-2])$/.test(m.value)) return false
  if (d.value && !/^(0[1-9]|[12]\d|3[01])$/.test(d.value)) return false
  if (d.value && !m.value) return false
  let out = y.value
  if (m.value) out += '-' + m.value
  if (d.value) out += '-' + d.value
  return out
}

function emite() {
  const v = valida()
  bad.value = v === false
  if (typeof v === 'string') emit('update:modelValue', v)
}

function onInput(cual, e) {
  if (cual === 'd') {
    digitos(e, 2)
    if (d.value.length === 2 && +d.value > 31) d.value = '3'
    if (d.value.length === 2 && !m.value) mEl.value.focus()
  } else if (cual === 'm') {
    digitos(e, 2)
    if (m.value.length === 2 && +m.value > 12) m.value = '1'
    if (m.value.length === 2 && y.value.length < 4) yEl.value.focus()
  } else {
    digitos(e, 4)
  }
  emite()
}

function onKey(cual, e) {
  if (e.key === 'Backspace' && !e.target.value) {
    e.preventDefault()
    ;(cual === 'y' ? mEl : cual === 'm' ? dEl : null)?.value?.focus()
  }
}

</script>

<template>
  <div class="fparcial" :class="{ bad }">
    <input
      ref="dEl"
      v-model="d"
      placeholder="dd"
      inputmode="numeric"
      @input="onInput('d', $event)"
      @keydown="onKey('d', $event)"
    /><span>/</span><input
      ref="mEl"
      v-model="m"
      placeholder="mm"
      inputmode="numeric"
      @input="onInput('m', $event)"
      @keydown="onKey('m', $event)"
    /><span>/</span><input
      ref="yEl"
      v-model="y"
      :placeholder="t('aaaa')"
      inputmode="numeric"
      @input="onInput('y', $event)"
      @keydown="onKey('y', $event)"
    />
  </div>
</template>

<style scoped>
.fparcial {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 4px 8px;
  background: var(--input);
  width: fit-content;
}
.fparcial:focus-within {
  border-color: var(--handle);
}
.fparcial.bad {
  border-color: var(--danger);
  background: var(--error-surface);
}
.fparcial span {
  color: var(--ink-muted);
  font-size: 12px;
}
input {
  border: none;
  outline: none;
  background: transparent;
  text-align: center;
  font-family: inherit;
  font-size: 13px;
  color: var(--ink);
  padding: 0;
  width: 24px;
}
input::placeholder {
  color: var(--ink-muted);
}
input:nth-child(5) {
  width: 42px; /* el año */
}
</style>
