<script setup>
import { t } from "../i18n"
import { computed, ref, watch } from 'vue'
import VueEasyLightbox from 'vue-easy-lightbox'
import { useGenealogy } from '../stores/genealogy'

const store = useGenealogy()
const visible = ref(false)
const index = ref(0)

const images = computed(() => store.lightbox?.images || [])

watch(
  () => store.lightbox,
  (lb) => {
    if (lb) {
      index.value = lb.index || 0
      visible.value = true
    }
  },
)

function close() {
  visible.value = false
  store.lightbox = null
}

</script>

<template>
  <VueEasyLightbox :visible="visible" :imgs="images" :index="index" @hide="close" />
</template>
