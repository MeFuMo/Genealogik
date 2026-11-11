import { t } from './i18n'
export const UNION_KINDS = {
  marriage: { get label() { return t("Matrimonio") }, color: 'var(--color-marriage, #2563eb)', dash: null },
  lovers: { get label() { return t("Amantes") }, color: 'var(--color-lovers, #9333ea)', dash: '7 5' },
  other: { get label() { return t("Otro vínculo") }, color: 'var(--color-other, #6b7280)', dash: null },
}

export const DESCENT_KINDS = {
  bio: { get label() { return t("Biológico") }, color: 'var(--color-bio, #44403c)', dash: null },
  adopt: { get label() { return t("Adoptivo") }, color: 'var(--color-adopt, #b45309)', dash: '7 5' },
  uncertain: { get label() { return t("Incierto") }, color: 'var(--color-uncertain, #78716c)', dash: '2 5' },
}

export const GENDERS = {
  m: { get label() { return t("Hombre") }, color: 'var(--color-m, #3b82f6)' },
  f: { get label() { return t("Mujer") }, color: 'var(--color-f, #ec4899)' },
  x: { get label() { return t("Sin especificar") }, color: 'var(--color-x, #a8a29e)' },
}

const EXT_ICONS = {
  jpg: '🖼', jpeg: '🖼', png: '🖼', gif: '🖼', webp: '🖼',
  pdf: '📄', txt: '📄',
  doc: '📝', docx: '📝', odt: '📝', rtf: '📝',
  xls: '📊', xlsx: '📊', csv: '📊',
  ppt: '📽️', pptx: '📽️',
  mp3: '🎵', wav: '🎵', ogg: '🎵', m4a: '🎵',
  mp4: '🎬', webm: '🎬', mov: '🎬',
}

export const mediaIcon = (path) => EXT_ICONS[(path.split('.').pop() || '').toLowerCase()] || '📎'
export const mediaName = (path) => decodeURIComponent(path.split('/').pop())

export const DOC_ACCEPT =
  '.pdf,.doc,.docx,.odt,.rtf,.txt,.xls,.xlsx,.csv,.ppt,.pptx,' +
  '.mp3,.wav,.ogg,.m4a,.mp4,.webm,.mov,image/*'

/** Agrupa rutas /data/.../media/<subruta> por su carpeta (la raíz, sin cabecera, primera). */
export function groupByFolder(paths) {
  const groups = new Map()
  for (const p of paths) {
    const rest = decodeURIComponent(p.split('/media/')[1] || '')
    const dir = rest.includes('/') ? rest.slice(0, rest.lastIndexOf('/')) : ''
    if (!groups.has(dir)) groups.set(dir, [])
    groups.get(dir).push(p)
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a === '' ? -1 : b === '' ? 1 : a.localeCompare(b)))
    .map(([folder, items]) => ({ folder, items }))
}

// ---------- fechas parciales ----------
// Formato canónico interno: 'AAAA' | 'AAAA-MM' | 'AAAA-MM-DD' (mes/día con ceros).
// Acepta lo que escriba el humano en varios formatos y null si no es interpretable.

function canonFecha(y, mo, d) {
  const mes = Number(mo)
  const dia = d ? Number(d) : 0
  if (mes < 1 || mes > 12) return null
  if (dia && (dia < 1 || dia > 31)) return null
  let out = `${y}-${String(mes).padStart(2, '0')}`
  if (d) out += `-${String(dia).padStart(2, '0')}`
  return out
}

/** Texto libre → fecha parcial canónica. '' si vacío; null si no se entiende. */
export function parseFecha(texto) {
  const t = String(texto ?? '').trim()
  if (!t) return ''
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (m) return canonFecha(m[1], m[2], m[3])
  m = t.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/) // dd/mm/aaaa
  if (m) return canonFecha(m[3], m[2], m[1])
  m = t.match(/^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})$/) // aaaa-mm-dd
  if (m) return canonFecha(m[1], m[2], m[3])
  m = t.match(/^(\d{1,2})[/\-.](\d{4})$/) // mm/aaaa
  if (m) return canonFecha(m[2], m[1])
  m = t.match(/^(\d{4})[/\-.](\d{1,2})$/) // aaaa-mm
  if (m) return canonFecha(m[1], m[2])
  if (/^\d{4}$/.test(t)) return t // solo año
  return null
}

/** Fecha canónica → texto español (12/03/1901 · 03/1901 · 1901); lo no canónico, tal cual. */
export function formatFecha(f) {
  const c = parseFecha(f)
  if (!c) return String(f ?? '')
  const p = c.split('-')
  return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : p.length === 2 ? `${p[1]}/${p[0]}` : p[0]
}
