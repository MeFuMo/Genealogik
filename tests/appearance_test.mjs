import assert from 'node:assert/strict'
import '../web/node_modules/vue/index.mjs'

const storage = new Map([['genealogik.colors', JSON.stringify({ highlight: '#123456', marriage: 'bad', unexpected: '#ffffff' })]])
const css = new Map()
globalThis.localStorage = { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) }
globalThis.document = { documentElement: { style: { setProperty: (key, value) => css.set(key, value) } } }
try {
  const { colors, setColor, applyPalette, palettes, colorFields, colorBlindMode } = await import('../web/src/appearance.js')
  assert.equal(colorBlindMode.value, false)
  colorBlindMode.value = true
  assert.equal(storage.get('genealogik.colorBlindMode'), 'true')
  colorBlindMode.value = false
  assert.equal(colors.highlight, '#123456')
  assert.equal(colors.marriage, palettes.default.colors.marriage)
  assert.equal(Object.hasOwn(colors, 'unexpected'), false)
  setColor('highlight', '#003366')
  assert.equal(css.get('--color-highlight'), '#003366')
  assert.equal(JSON.parse(storage.get('genealogik.colors')).highlight, '#003366')
  setColor('highlight', 'red; display:none')
  setColor('__proto__', '#ffffff')
  assert.equal(colors.highlight, '#003366')
  const luminance = hex => {
    const rgb = hex.match(/[\da-f]{2}/gi).map(x => parseInt(x, 16) / 255).map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4)
    return .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2]
  }
  for (const [key, palette] of Object.entries(palettes)) {
    assert.deepEqual(Object.keys(palette.colors).sort(), Object.keys(colorFields).sort())
    applyPalette(key)
    assert.equal(colors.highlight, palette.colors.highlight)
    for (const role of ['highlight', 'selected']) {
      const contrast = (luminance('#fffdf6') + .05) / (luminance(colors[role]) + .05)
      assert.ok(contrast >= 3, `${key}/${role}: contrast ${contrast}`)
    }
  }
  applyPalette('missing')
  assert.equal(colors.highlight, palettes.monochrome.colors.highlight)
  console.log('Appearance: validated preferences, live CSS, persistence, presets and highlight contrast >= 3:1: OK')
} finally { delete globalThis.document; delete globalThis.localStorage }
