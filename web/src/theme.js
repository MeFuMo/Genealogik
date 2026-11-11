import { computed, ref, watch } from 'vue'

const choices = ['light', 'dark', 'system']
let saved = 'system'
try {
  const value = globalThis.localStorage?.getItem('genealogik.theme')
  if (choices.includes(value)) saved = value
} catch { /* El tema funciona aunque el almacenamiento esté bloqueado. */ }
const media = typeof window !== 'undefined' ? window.matchMedia?.('(prefers-color-scheme: dark)') : null
const systemDark = ref(media?.matches || false)
media?.addEventListener('change', event => { systemDark.value = event.matches })
export const theme = ref(saved)
export const effectiveTheme = computed(() => theme.value === 'system' ? (systemDark.value ? 'dark' : 'light') : theme.value)
export function setTheme(value) { if (choices.includes(value)) theme.value = value }
watch(effectiveTheme, value => {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute?.('data-theme', value)
    if (document.documentElement.style) document.documentElement.style.colorScheme = value
  }
}, { immediate: true, flush: 'sync' })
watch(theme, value => {
  try { globalThis.localStorage?.setItem('genealogik.theme', value) } catch { /* Opcional. */ }
}, { flush: 'sync' })

function luminance(rgb) {
  const channels = rgb.map(channel => {
    const value = channel / 255
    return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4
  })
  return .2126 * channels[0] + .7152 * channels[1] + .0722 * channels[2]
}

/** Eleva el contraste de colores predeterminados; los personalizados se omiten. */
export function adaptThemeColor(value) {
  if (effectiveTheme.value !== 'dark' || !/^#[0-9a-f]{6}$/i.test(value)) return value
  const rgb = value.match(/[0-9a-f]{2}/gi).map(channel => parseInt(channel, 16))
  const background = luminance([35, 42, 52])
  for (let mix = 0; mix <= 1; mix += .05) {
    const next = rgb.map(channel => Math.round(channel + (255 - channel) * mix))
    if ((luminance(next) + .05) / (background + .05) >= 3.5) {
      return '#' + next.map(channel => channel.toString(16).padStart(2, '0')).join('')
    }
  }
  return '#ffffff'
}
