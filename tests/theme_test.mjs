import assert from 'node:assert/strict'
import '../web/node_modules/vue/index.mjs'

const storage = new Map()
const css = new Map()
const attributes = new Map()
let systemChange
globalThis.localStorage = { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) }
globalThis.document = { documentElement: { setAttribute: (key, value) => attributes.set(key, value), style: { setProperty: (key, value) => css.set(key, value) } } }
globalThis.window = { matchMedia: () => ({ matches: false, addEventListener: (_event, callback) => { systemChange = callback } }) }
try {
  const { theme, effectiveTheme, setTheme, adaptThemeColor } = await import('../web/src/theme.js')
  const { colors, displayColors, setColor, applyPalette } = await import('../web/src/appearance.js')
  assert.equal(theme.value, 'system')
  assert.equal(effectiveTheme.value, 'light')
  setTheme('dark')
  assert.equal(attributes.get('data-theme'), 'dark')
  assert.equal(storage.get('genealogik.theme'), 'dark')
  assert.notEqual(adaptThemeColor('#111111'), '#111111')
  assert.notEqual(displayColors.value.selected, colors.selected)
  setColor('marriage', '#123456')
  assert.equal(displayColors.value.marriage, '#123456', 'Custom colors are preserved in dark mode')
  setTheme('light')
  assert.equal(displayColors.value.selected, colors.selected)
  assert.equal(displayColors.value.marriage, '#123456')
  setTheme('system')
  systemChange({ matches: true })
  assert.equal(effectiveTheme.value, 'dark')
  systemChange({ matches: false })
  assert.equal(effectiveTheme.value, 'light')
  setTheme('invalid')
  assert.equal(theme.value, 'system')
  setTheme('dark')
  applyPalette('monochrome')
  assert.notEqual(displayColors.value.marriage, colors.marriage, 'Preset colors adapt for dark contrast')
  assert.equal(css.get('--color-marriage'), displayColors.value.marriage)
  console.log('Theme: light/dark/system, live OS changes, persistence, preset adaptation and preserved custom colors: OK')
} finally { delete globalThis.document; delete globalThis.localStorage; delete globalThis.window }
