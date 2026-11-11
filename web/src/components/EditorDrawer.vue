<script setup>
import { t } from "../i18n"
import { computed, ref } from 'vue'
import { useGenealogy } from '../stores/genealogy'
import { GENDERS, mediaIcon, mediaName, groupByFolder, DOC_ACCEPT } from '../constants'
import FechaParcial from './FechaParcial.vue'

const store = useGenealogy()
const person = computed(() => store.personById(store.drawerPersonId))
const docFolder = ref('')
const imgFolder = ref('')

function onUpload(event, slot) {
  const files = [...event.target.files]
  const folder = (slot === 'docs' ? docFolder.value : imgFolder.value).trim()
  if (files.length) store.uploadMedia(person.value.id, files, slot, folder)
  event.target.value = ''
}

/** Carpetas ya usadas por esta persona, para el datalist. */
const knownFolders = computed(() => {
  const set = new Set()
  for (const path of [...(person.value?.data.docs || []), ...(person.value?.data.images || [])]) {
    const rest = decodeURIComponent(path.split('/media/')[1] || '')
    if (rest.includes('/')) set.add(rest.slice(0, rest.lastIndexOf('/')))
  }
  return [...set].sort()
})

</script>

<template>
  <transition name="drawer">
    <aside v-if="person && store.editing" class="drawer" :inert="!store.editing || undefined">
      <header>
        <h2>{{ t("Editar persona") }}</h2>
        <button class="close" @click="store.drawerPersonId = null">✕</button>
      </header>

      <div class="scroll">
        <label>{{ t("Nombre *") }}
          <input v-model="person.data.name" :placeholder="t('Nombre y apellidos')" />
        </label>

        <label>{{ t("Subtítulo") }}
          <input v-model="person.data.subtitle" :placeholder="t('Apodo o dato corto (&quot;el Tuerto&quot;)')" />
        </label>

        <label>{{ t("Oficio") }}
          <input v-model="person.data.oficio" :placeholder="t('Labrador, modista, herrero…')" />
        </label>

        <label>{{ t("Sexo") }}
          <select v-model="person.data.gender">
            <option v-for="(g, key) in GENDERS" :key="key" :value="key">{{ g.label }}</option>
          </select>
        </label>

        <div class="dates-row">
          <label>{{ t("Nacimiento") }}
            <FechaParcial v-model="person.data.birth.date" @keydown.stop />
            <span class="chk"><input v-model="person.data.birth.doubtful" type="checkbox" /> {{ t("dudosa ?") }}</span>
          </label>
          <label>{{ t("Fallecimiento") }}
            <FechaParcial v-model="person.data.death.date" @keydown.stop />
            <span class="chk"><input v-model="person.data.death.doubtful" type="checkbox" /> {{ t("dudosa ?") }}</span>
          </label>
        </div>

        <fieldset>
          <legend>{{ t("Galería de imágenes") }} ({{ person.data.images.length }})</legend>
          <template v-for="g in groupByFolder(person.data.images)" :key="g.folder">
            <div v-if="g.folder" class="fhead">📁 {{ g.folder }}</div>
            <div class="media-grid">
              <div v-for="img in g.items" :key="img" class="thumb">
                <img :src="img" alt="" @click="store.openImages(person.id, person.data.images.indexOf(img))" />
                <button :title="t('Quitar')" @click="store.removeMedia(person.id, img, 'images')">✕</button>
              </div>
            </div>
          </template>
          <div class="upload-row">
            <label class="upload">{{ t("+ Añadir imágenes") }}
              <input type="file" accept="image/*" multiple hidden @change="onUpload($event, 'images')" />
            </label>
            <input v-model="imgFolder" list="folders-dl" class="folder-in" :placeholder="t('carpeta (opcional)')" />
          </div>
        </fieldset>

        <fieldset>
          <legend>{{ t("Documentación escaneada") }} ({{ person.data.docs.length }})</legend>
          <template v-for="g in groupByFolder(person.data.docs)" :key="g.folder">
            <div v-if="g.folder" class="fhead">📁 {{ g.folder }}</div>
            <ul class="doclist">
              <li v-for="doc in g.items" :key="doc">
                <a :href="doc" target="_blank">{{ mediaIcon(doc) }} {{ mediaName(doc) }}</a>
                <button @click="store.removeMedia(person.id, doc, 'docs')">✕</button>
              </li>
            </ul>
          </template>
          <div class="upload-row">
            <label class="upload">{{ t("+ Añadir documentos") }}
              <input type="file" :accept="DOC_ACCEPT" multiple hidden @change="onUpload($event, 'docs')" />
            </label>
            <input v-model="docFolder" list="folders-dl" class="folder-in" :placeholder="t('carpeta (opcional)')" />
          </div>
          <datalist id="folders-dl">
            <option v-for="f in knownFolders" :key="f" :value="f" />
          </datalist>
        </fieldset>

        <label>{{ t("Notas") }}
          <textarea v-model="person.data.notes" rows="7" :placeholder="t('Biografía, investigación, fuentes…')" />
        </label>
      </div>
    </aside>
  </transition>
</template>

<style scoped>
.drawer {
  position: fixed;
  top: 52px;
  right: 0;
  bottom: 0;
  width: 340px;
  background: var(--card);
  border-left: 1px solid var(--line);
  box-shadow: -8px 0 24px rgba(60, 45, 20, 0.12);
  display: flex;
  flex-direction: column;
  z-index: 20;
}
header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  border-bottom: 1px solid var(--hover);
}
h2 {
  margin: 0;
  font-family: Georgia, serif;
  font-size: 17px;
  color: var(--ink);
}
.close {
  border: none;
  background: none;
  cursor: pointer;
  color: var(--ink-muted);
  font-size: 15px;
}
.close:hover {
  color: var(--ink);
}
.scroll {
  overflow-y: auto;
  padding: 14px 16px 30px;
  display: flex;
  flex-direction: column;
  gap: 13px;
}
label {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: var(--ink-soft);
}
input:not([type='checkbox']),
select,
textarea {
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 7px 10px;
  font-size: 13.5px;
  background: var(--input);
  color: var(--ink);
  font-family: inherit;
}
textarea {
  resize: vertical;
}
.chk {
  flex-direction: row;
  align-items: center;
  gap: 5px;
  margin-top: 3px;
}
.dates-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
fieldset {
  border: 1px dashed var(--line);
  border-radius: 10px;
  padding: 10px;
  margin: 0;
}
legend {
  font-size: 12px;
  color: var(--ink-soft);
  padding: 0 6px;
}
.media-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 8px;
}
.thumb {
  position: relative;
}
.thumb img {
  width: 56px;
  height: 56px;
  object-fit: cover;
  border-radius: 8px;
  border: 1px solid var(--line);
  cursor: zoom-in;
}
.thumb button {
  position: absolute;
  top: -6px;
  right: -6px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: none;
  background: var(--ink-secondary);
  color: var(--card);
  font-size: 10px;
  cursor: pointer;
  line-height: 1;
}
.upload {
  display: inline-block;
  border: 1px solid var(--line-strong);
  border-radius: 8px;
  padding: 6px 12px;
  cursor: pointer;
  font-size: 12.5px;
  color: var(--ink-secondary);
  background: var(--button);
  width: fit-content;
}
.upload:hover {
  background: var(--hover);
}
.upload-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.folder-in {
  flex: 1;
  min-width: 0;
  border: 1px solid var(--line);
  border-radius: 7px;
  padding: 5px 8px;
  font-size: 11.5px;
  background: var(--input);
}
.doclist {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.fhead {
  font-size: 12px;
  color: var(--ink-secondary);
  font-weight: bold;
  margin-top: 6px;
}
.doclist li {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 12.5px;
}
.doclist a {
  color: #2563eb;
  text-decoration: none;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.doclist button {
  border: none;
  background: none;
  color: var(--danger);
  cursor: pointer;
}

.drawer-enter-active,
.drawer-leave-active {
  transition: transform 0.22s ease;
}
.drawer-enter-from,
.drawer-leave-to {
  transform: translateX(100%);
}
</style>
