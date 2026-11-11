import { computed, reactive, ref, watch } from 'vue'
import { adaptThemeColor } from './theme.js'

export const colorFields = {
  highlight: 'Resaltado de parentesco', selected: 'Persona seleccionada',
  marriage: 'Matrimonio', lovers: 'Amantes', other: 'Otro vínculo',
  bio: 'Biológico', adopt: 'Adoptivo', uncertain: 'Incierto',
  m: 'Hombre', f: 'Mujer', x: 'Sin especificar',
}
export const palettes = {
  default: { label: 'Original con resaltado intenso', colors: {
    highlight: '#005fcc', selected: '#111827', marriage: '#2563eb', lovers: '#9333ea', other: '#6b7280',
    bio: '#44403c', adopt: '#b45309', uncertain: '#78716c', m: '#3b82f6', f: '#ec4899', x: '#a8a29e',
  } },
  blueOrange: { label: 'Azul y naranja', colors: {
    highlight: '#005a9c', selected: '#111111', marriage: '#0072b2', lovers: '#a64b00', other: '#595959',
    bio: '#222222', adopt: '#a64b00', uncertain: '#595959', m: '#0072b2', f: '#a64b00', x: '#595959',
  } },
  purpleTeal: { label: 'Morado y verde azulado', colors: {
    highlight: '#7030a0', selected: '#111111', marriage: '#7030a0', lovers: '#006b63', other: '#595959',
    bio: '#222222', adopt: '#006b63', uncertain: '#595959', m: '#7030a0', f: '#006b63', x: '#595959',
  } },
  monochrome: { label: 'Monocromo de alto contraste', colors: {
    highlight: '#111111', selected: '#111111', marriage: '#222222', lovers: '#222222', other: '#555555',
    bio: '#222222', adopt: '#222222', uncertain: '#555555', m: '#222222', f: '#555555', x: '#777777',
  } },
}

const validColor = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
export const colors = reactive({ ...palettes.default.colors })
const customColors = reactive(new Set())
export const colorBlindMode = ref(false)
try {
  const saved = JSON.parse(globalThis.localStorage?.getItem('genealogik.colors') || '{}')
  for (const key of Object.keys(colorFields)) if (validColor(saved?.[key])) colors[key] = saved[key]
  const explicit = JSON.parse(globalThis.localStorage?.getItem('genealogik.customColors') || 'null')
  for (const key of Object.keys(colorFields)) {
    if (Array.isArray(explicit) ? explicit.includes(key) : !Object.values(palettes).some(palette => palette.colors[key] === colors[key])) customColors.add(key)
  }
  colorBlindMode.value = globalThis.localStorage?.getItem('genealogik.colorBlindMode') === 'true'
} catch { /* Las preferencias dañadas o bloqueadas no impiden abrir la aplicación. */ }

export function setColor(key, value) {
  if (Object.hasOwn(colorFields, key) && validColor(value)) { customColors.add(key); colors[key] = value }
}
export function applyPalette(key) {
  if (Object.hasOwn(palettes, key)) { customColors.clear(); Object.assign(colors, palettes[key].colors) }
}
export function captureAppearance() {
  return { colors: { ...colors }, customColors: [...customColors], colorBlindMode: colorBlindMode.value }
}
export function restoreAppearance(snapshot) {
  customColors.clear()
  for (const key of snapshot.customColors) customColors.add(key)
  Object.assign(colors, snapshot.colors)
  colorBlindMode.value = snapshot.colorBlindMode
}

export const displayColors = computed(() => Object.fromEntries(Object.entries(colors).map(([key, value]) => [key, customColors.has(key) ? value : adaptThemeColor(value)])))
watch(displayColors, () => {
  for (const [key, value] of Object.entries(displayColors.value)) {
    if (typeof document !== 'undefined') document.documentElement.style?.setProperty(`--color-${key}`, value)
  }
  try {
    globalThis.localStorage?.setItem('genealogik.colors', JSON.stringify(colors))
    globalThis.localStorage?.setItem('genealogik.customColors', JSON.stringify([...customColors]))
  } catch { /* Opcional. */ }
}, { immediate: true, flush: 'sync' })

watch(colorBlindMode, value => {
  try { globalThis.localStorage?.setItem('genealogik.colorBlindMode', String(value)) } catch { /* Opcional. */ }
}, { flush: 'sync' })
