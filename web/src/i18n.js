import { ref, watch } from 'vue'
import es from './locales/es.json'
import en from './locales/en.json'

export const messages = { es, en }
let initial = 'es'
try {
  const saved = globalThis.localStorage?.getItem('genealogik.language')
  const browser = globalThis.navigator?.language?.split('-')[0]
  initial = Object.hasOwn(messages, saved) ? saved : Object.hasOwn(messages, browser) ? browser : 'es'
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
