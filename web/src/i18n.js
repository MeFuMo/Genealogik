import { ref, watch } from 'vue'
import es from './locales/es.json'
import en from './locales/en.json'
import valencia from './locales/ca-valencia.json'
import gl from './locales/gl.json'
import eu from './locales/eu.json'
import fr from './locales/fr.json'
import it from './locales/it.json'
import de from './locales/de.json'

export const messages = { es, en, 'ca-valencia': valencia, gl, eu, fr, it, de }
export const languages = [
  { code: 'es', name: 'Castellano' }, { code: 'en', name: 'English' },
  { code: 'ca-valencia', name: 'Valencià' }, { code: 'gl', name: 'Galego' },
  { code: 'eu', name: 'Euskara' }, { code: 'fr', name: 'Français' },
  { code: 'it', name: 'Italiano' }, { code: 'de', name: 'Deutsch' },
]

export function resolveLocale(value) {
  const tag = String(value || '').toLowerCase()
  if (Object.hasOwn(messages, tag)) return tag
  if (tag.split('-')[0] === 'ca') return 'ca-valencia'
  const base = tag.split('-')[0]
  return Object.hasOwn(messages, base) ? base : 'es'
}
let initial = 'es'
try {
  const saved = globalThis.localStorage?.getItem('genealogik.language')
  initial = Object.hasOwn(messages, saved) ? saved : resolveLocale(globalThis.navigator?.language)
} catch { /* Storage may be disabled; Spanish remains the default. */ }

export const locale = ref(initial)

export function t(key, params = {}) {
  const message = messages[locale.value]?.[key] ?? es[key] ?? key
  return message.replace(/\{(\w+)\}/g, (match, name) => String(params[name] ?? match))
}

export function setLocale(value) {
  if (Object.hasOwn(messages, value)) locale.value = value
}

watch(locale, (value) => {
  if (typeof document !== 'undefined') document.documentElement.lang = value
  try { globalThis.localStorage?.setItem('genealogik.language', value) } catch { /* Optional persistence. */ }
}, { immediate: true, flush: 'sync' })
