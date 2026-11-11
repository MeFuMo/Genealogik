<script setup>
import { computed, onMounted, onBeforeUnmount, ref } from 'vue'
import { t, locale, setLocale, languages } from '../i18n'
import LanguageFlag from './LanguageFlag.vue'

const menu = ref(null)
const current = computed(() => languages.find(language => language.code === locale.value) || languages[0])
function close(focus = false) {
  if (!menu.value) return
  menu.value.open = false
  if (focus) menu.value.querySelector('summary').focus()
}
function choose(code) { setLocale(code); close(true) }
function outside(event) { if (!menu.value?.contains(event.target)) close() }
onMounted(() => document.addEventListener('pointerdown', outside))
onBeforeUnmount(() => document.removeEventListener('pointerdown', outside))
</script>

<template>
  <details ref="menu" class="language-switcher" @keydown.esc.stop.prevent="close(true)">
    <summary :aria-label="t('Idioma') + ': ' + current.name" :title="t('Idioma')">
      <LanguageFlag :code="current.code" /><span :lang="current.code">{{ current.name }}</span><span aria-hidden="true">▾</span>
    </summary>
    <ul :aria-label="t('Idioma')">
      <li v-for="language in languages" :key="language.code">
        <button type="button" :lang="language.code" :aria-current="locale === language.code ? 'true' : undefined" @click="choose(language.code)">
          <LanguageFlag :code="language.code" /><span>{{ language.name }}</span>
          <span v-if="locale === language.code" aria-hidden="true">✓</span>
        </button>
      </li>
    </ul>
  </details>
</template>

<style scoped>
.language-switcher { position: relative; flex: 0 0 auto; font-size: 12px; }
summary, button { display: flex; align-items: center; gap: 7px; cursor: pointer; }
summary { list-style: none; padding: 5px 7px; border: 1px solid var(--line); border-radius: 6px; background: var(--card); color: var(--ink); }
summary::-webkit-details-marker { display: none; }
ul { position: absolute; top: calc(100% + 5px); left: 0; z-index: 60; min-width: 160px; max-height: calc(100dvh - 70px); overflow: auto; margin: 0; padding: 5px; list-style: none; border: 1px solid var(--line); border-radius: 8px; background: var(--card); box-shadow: 0 6px 18px rgb(0 0 0 / .18); }
button { width: 100%; padding: 7px; border: 0; border-radius: 4px; background: transparent; color: var(--ink); text-align: left; font: inherit; }
button:hover, button[aria-current='true'] { background: var(--hover); }
summary:focus-visible, button:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
</style>
