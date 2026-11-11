<script setup>
import { t } from "./i18n"
import { onMounted } from 'vue'
import { useGenealogy } from './stores/genealogy'
import WorkspaceBar from './components/WorkspaceBar.vue'
import CanvasFlow from './components/CanvasFlow.vue'
import EditorDrawer from './components/EditorDrawer.vue'
import LightboxGallery from './components/LightboxGallery.vue'

const store = useGenealogy()
onMounted(() => store.init().catch((e) => alert(t("No se pudo conectar con el servidor: ") + e.message)))

</script>

<template>
  <div class="app">
    <WorkspaceBar />
    <main class="main" :inert="store.restoringHistory || undefined">
      <CanvasFlow />
      <EditorDrawer />
      <LightboxGallery />
    </main>
  </div>
</template>

<style scoped>
.app {
  display: flex;
  flex-direction: column;
  height: 100%;
}
.main {
  flex: 1;
  position: relative;
  overflow: hidden;
}
</style>
