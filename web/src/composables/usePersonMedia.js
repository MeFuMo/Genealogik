/** Adjuntos y apertura de medios de una persona; conserva archivos para deshacer. */
export function usePersonMedia({ current, personById, lightbox, commitHistory, uploadFile, t, canEdit = () => true }) {
  // ---------- medios ----------
  async function uploadMedia(personId, files, slot, folder = '') {
    if (!canEdit()) return
    const slug = current.value
    const person = personById(personId)
    if (!person) return
    for (const file of files) {
      try {
        if (current.value !== slug) throw new Error(t("El árbol abierto ha cambiado. Vuelve a seleccionar los archivos."))
        const { path } = await uploadFile(slug, file, folder)
        if (current.value !== slug) {
          alert(t("El archivo se subió al árbol anterior, pero no se vinculó. Vuelve a abrirlo para añadirlo."))
          return
        }
        const activePerson = personById(personId)
        if (activePerson && canEdit()) {
          commitHistory()
          activePerson.data[slot].push(path)
        }
      } catch (err) {
        alert(t('No se pudo subir {name}: {error}', { name: file.name, error: err.message }))
      }
    }
  }

  async function removeMedia(personId, path, slot) {
    if (!canEdit()) return
    const person = personById(personId)
    if (!person) return
    commitHistory()
    // Quitar el vínculo conserva el archivo para poder restaurarlo con Deshacer.
    person.data[slot] = person.data[slot].filter((p) => p !== path)
  }

  // ---------- UI ----------
  function openImages(personId, index = 0) {
    const p = personById(personId)
    if (p?.data.images.length) lightbox.value = { images: [...p.data.images], index }
  }

  function openDoc(path) {
    window.open(path, '_blank')
  }

  return { uploadMedia, removeMedia, openImages, openDoc }
}
