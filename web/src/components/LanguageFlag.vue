<script setup>
defineProps({ code: { type: String, required: true } })
</script>

<template>
  <svg viewBox="0 0 30 20" aria-hidden="true" focusable="false" :data-flag="code">
    <template v-if="code === 'es'">
      <path fill="#aa151b" d="M0 0h30v20H0z" /><path fill="#f1bf00" d="M0 5h30v10H0z" />
    </template>
    <template v-else-if="code === 'en'">
      <path fill="#012169" d="M0 0h30v20H0z" />
      <path stroke="#fff" stroke-width="4" d="m0 0 30 20M30 0 0 20" />
      <path stroke="#c8102e" stroke-width="1.5" d="m0 0 30 20M30 0 0 20" />
      <path stroke="#fff" stroke-width="6" d="M15 0v20M0 10h30" />
      <path stroke="#c8102e" stroke-width="3" d="M15 0v20M0 10h30" />
    </template>
    <template v-else-if="code === 'ca-valencia'">
      <path fill="#f7c600" d="M0 0h30v20H0z" />
      <path stroke="#c8102e" stroke-width="2.22" d="M6 3.33h24M6 7.78h24M6 12.22h24M6 16.67h24" />
      <path fill="#0057a8" d="M0 0h6v20H0z" data-blue-stripe="true" />
      <path stroke="#f7c600" stroke-width=".5" d="M6 0v20" />
    </template>
    <template v-else-if="code === 'gl'">
      <path fill="#fff" d="M0 0h30v20H0z" /><path stroke="#0099d8" stroke-width="5" d="M0-3 30 23" />
    </template>
    <template v-else-if="code === 'eu'">
      <path fill="#d52b1e" d="M0 0h30v20H0z" /><path stroke="#009b48" stroke-width="4" d="m0 0 30 20M30 0 0 20" />
      <path stroke="#fff" stroke-width="3" d="M15 0v20M0 10h30" />
    </template>
    <template v-else-if="code === 'fr' || code === 'it'">
      <path fill="#fff" d="M0 0h30v20H0z" />
      <path :fill="code === 'fr' ? '#002395' : '#009246'" d="M0 0h10v20H0z" /><path fill="#ed2939" d="M20 0h10v20H20z" />
    </template>
    <template v-else-if="code === 'de'">
      <path fill="#ffce00" d="M0 0h30v20H0z" /><path fill="#d00" d="M0 6.67h30v6.66H0z" /><path fill="#111" d="M0 0h30v6.67H0z" />
    </template>
  </svg>
</template>

<style scoped>
svg { display: block; width: 24px; height: 16px; flex: 0 0 24px; overflow: hidden; border-radius: 1px; box-shadow: 0 0 0 1px rgb(0 0 0 / .15); }
</style>
