<script setup>
import { t, locale, setLocale } from '../i18n'

const languages = [{ code: 'es', name: 'Castellano' }, { code: 'en', name: 'English' }]
</script>

<template>
  <div class="language-switcher" role="group" :aria-label="t('Idioma')">
    <button v-for="language in languages" :key="language.code" type="button"
      :title="language.name" :aria-label="language.name" :aria-pressed="locale === language.code"
      :lang="language.code" @click="setLocale(language.code)">
      <svg v-if="language.code === 'es'" viewBox="0 0 30 20" aria-hidden="true" focusable="false">
        <path fill="#aa151b" d="M0 0h30v20H0z" />
        <path fill="#f1bf00" d="M0 5h30v10H0z" />
      </svg>
      <svg v-else viewBox="0 0 30 20" aria-hidden="true" focusable="false">
        <path fill="#012169" d="M0 0h30v20H0z" />
        <path stroke="#fff" stroke-width="4" d="m0 0 30 20M30 0 0 20" />
        <path stroke="#c8102e" stroke-width="1.5" d="m0 0 30 20M30 0 0 20" />
        <path stroke="#fff" stroke-width="6" d="M15 0v20M0 10h30" />
        <path stroke="#c8102e" stroke-width="3" d="M15 0v20M0 10h30" />
      </svg>
    </button>
  </div>
</template>

<style scoped>
.language-switcher { display: flex; align-items: center; gap: 3px; flex: 0 0 auto; }
button { display: grid; place-items: center; padding: 3px; border: 1px solid transparent; border-radius: 4px; background: transparent; cursor: pointer; }
svg { display: block; width: 24px; height: 16px; overflow: hidden; border-radius: 1px; }
button[aria-pressed='true'] { border-color: #292524; background: #fffdf6; }
button:hover { background: #fffdf6; }
button:focus-visible { outline: 2px solid #005fcc; outline-offset: 2px; }
</style>
