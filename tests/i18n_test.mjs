import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createServer } from '../web/node_modules/vite/dist/node/index.js'
import { createSSRApp, nextTick } from '../web/node_modules/vue/index.mjs'
import { createPinia } from '../web/node_modules/pinia/dist/pinia.mjs'
import { renderToString } from '../web/node_modules/@vue/server-renderer/dist/server-renderer.esm-bundler.js'

const storage = new Map([['genealogik.language', 'es']])
globalThis.localStorage = { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) }
globalThis.document = { documentElement: { lang: '' } }
const server = await createServer({ root: fileURLToPath(new URL('../web/', import.meta.url)), optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' })
try {
  const i18n = await server.ssrLoadModule('/src/i18n.js')
  const { t, setLocale, locale, messages, languages, resolveLocale } = i18n
  assert.equal(languages.length, 8)
  for (const [code, catalogue] of Object.entries(messages)) {
    assert.deepEqual(Object.keys(messages.es).sort(), Object.keys(catalogue).sort(), code)
    for (const key of Object.keys(messages.es)) {
      assert.ok(catalogue[key].trim(), `${code}: ${key}`)
      assert.deepEqual(messages.es[key].match(/\{\w+\}/g), catalogue[key].match(/\{\w+\}/g), `${code}: ${key}`)
    }
  }
  const bar = (await server.ssrLoadModule('/src/components/WorkspaceBar.vue')).default
  const drawer = (await server.ssrLoadModule('/src/components/EditorDrawer.vue')).default
  const help = (await server.ssrLoadModule('/src/components/HelpMenu.vue')).default
  const helpSource = readFileSync(new URL('../web/src/components/HelpMenu.vue', import.meta.url), 'utf8')
  const helpKeys = [...helpSource.matchAll(/\['([^']+)', '([^']+)'\]/g)].flatMap(match => [match[1], match[2]])
  helpKeys.push(...[...helpSource.matchAll(/title: '([^']+)'/g)].map(match => match[1]))
  for (const [code, catalogue] of Object.entries(messages)) {
    for (const key of helpKeys) assert.ok(Object.hasOwn(catalogue, key), `${code}: missing help message ${key}`)
  }
  const languageSwitcher = (await server.ssrLoadModule('/src/components/LanguageSwitcher.vue')).default
  const { useGenealogy } = await server.ssrLoadModule('/src/stores/genealogy.js')
  const pinia = createPinia()
  const store = useGenealogy(pinia)
  store.nodes = [{ id: 'p', type: 'person', position: { x: 0, y: 0 }, data: {
    name: 'María García', notes: 'Notas originales', gender: 'f', images: [], docs: [], birth: { date: '' }, death: { date: '' },
  } }]
  store.drawerPersonId = 'p'
  const render = component => renderToString(createSSRApp(component).use(pinia))
  setLocale('es')
  assert.match(await render(drawer), /Editar persona/)
  const spanishSwitcher = await render(languageSwitcher)
  assert.equal((spanishSwitcher.match(/<button\b/g) || []).length, 8)
  assert.doesNotMatch(spanishSwitcher, /<select\b/)
  assert.match(spanishSwitcher, /lang="es" aria-current="true"/)
  assert.match(spanishSwitcher, /data-blue-stripe="true"/)
  const spanishHelp = await render(help)
  assert.equal((spanishHelp.match(/<strong\b/g) || []).length, 25)
  assert.match(spanishHelp, /aria-label="Ayuda"/)
  assert.match(spanishHelp, /Pulsa Supr \(Del en inglés\)/)
  setLocale('en')
  await nextTick()
  assert.equal(locale.value, 'en')
  assert.equal(document.documentElement.lang, 'en')
  assert.equal(storage.get('genealogik.language'), 'en')
  assert.match(await render(bar), /Language/)
  assert.match(await render(languageSwitcher), /lang="en" aria-current="true"/)
  const englishHelp = await render(help)
  assert.equal((englishHelp.match(/<strong\b/g) || []).length, 25)
  assert.match(englishHelp, /Double-click the canvas/)
  assert.match(englishHelp, /Hold Shift/)
  assert.match(englishHelp, /View mode/)
  assert.match(englishHelp, /Edit mode/)
  const english = await render(drawer)
  assert.match(english, /Edit person/)
  assert.match(english, /Occupation/)
  assert.match(english, /María García/)
  assert.equal(store.nodes[0].data.notes, 'Notas originales')
  assert.match(t('¿Mover "{name}" a la papelera? Podrás recuperarla de data/_trash/', { name: 'Familia' }), /Move "Familia"/)
  setLocale('zz')
  assert.equal(locale.value, 'en')
  const api = await server.ssrLoadModule('/src/api.js')
  const originalFetch = globalThis.fetch
  try {
    globalThis.fetch = async () => new Response(JSON.stringify({ detail: 'Árbol dañado y sin copia recuperable' }), { status: 400 })
    await assert.rejects(api.getGraph('test'), /damaged and no recoverable backup/)
    globalThis.fetch = async () => { throw new TypeError('Failed to fetch') }
    await assert.rejects(api.getWorkspaces(), /Could not connect/)
  } finally { globalThis.fetch = originalFetch }
  const constants = await server.ssrLoadModule('/src/constants.js')
  assert.equal(constants.UNION_KINDS.marriage.label, 'Marriage')
  setLocale('es')
  assert.equal(constants.UNION_KINDS.marriage.label, 'Matrimonio')
  for (const language of languages) {
    setLocale(language.code)
    assert.equal(document.documentElement.lang, language.code)
    assert.equal(storage.get('genealogik.language'), language.code)
    const translatedHelp = await render(help)
    assert.equal(translatedHelp.match(/<strong\b/g).length, 25)
    assert.equal(translatedHelp.match(/<h3\b/g).length, 6)
    for (const title of ['Buscar personas', 'Comparación de ramas', 'Preferencias', 'Copia de seguridad']) {
      assert.ok(translatedHelp.includes(messages[language.code][title]), `${language.code}: ${title}`)
    }
    assert.equal(t('Matrimonio'), messages[language.code].Matrimonio)
  }
  assert.equal(resolveLocale('ca-ES-valencia'), 'ca-valencia')
  assert.equal(resolveLocale('de-CH'), 'de')
  assert.equal(resolveLocale('eu-ES'), 'eu')
  // Every literal translation call must have an entry in both catalogues.
  const { readdirSync } = await import('node:fs')
  function check(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = new URL(entry.name + (entry.isDirectory() ? '/' : ''), dir)
      if (entry.isDirectory()) check(path)
      else if (/\.(vue|js)$/.test(entry.name)) {
        for (const match of readFileSync(path, 'utf8').matchAll(/\bt\((['"])(.*?)\1/g)) {
          const key = match[2].replaceAll('&quot;', '"')
          assert.ok(Object.hasOwn(messages.es, key), `Missing translation: ${key}`)
        }
      }
    }
  }
  check(new URL('../web/src/', import.meta.url))
  console.log('i18n: catalogues, rendered ES/EN interface, persistence, interpolation and unchanged user data: OK')
} finally {
  await server.close()
  delete globalThis.document
  delete globalThis.localStorage
}
