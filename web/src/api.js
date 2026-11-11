import { t, messages } from './i18n'

class ApiError extends Error {
  constructor(key) { super(); this.key = key }
  get message() { return t(this.key) }
}

function request(...args) {
  return fetch(...args).catch(() => { throw new ApiError('No se pudo conectar con el servidor: ') })
}

async function j(res) {
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    const detail = body?.detail
    const message = typeof detail === 'string' && Object.hasOwn(messages.es, detail) ? detail :
      res.status === 404 ? 'El árbol o archivo ya no existe.' :
      res.status === 422 ? 'Los datos enviados no son válidos.' :
      'El servidor no pudo completar la operación.'
    throw new ApiError(message)
  }
  return res.json()
}

const post = (url, body) =>
  request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).then(j)

export const getWorkspaces = () => request('/api/workspaces').then(j)
async function downloadExport(slug, type, options) {
  const response = await request(`/api/workspaces/${encodeURIComponent(slug)}/export-${type}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(options),
  })
  if (!response.ok) await j(response)
  const filename = response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1] || 'genealogik.html'
  return { blob: await response.blob(), filename }
}
export const exportHtml = (slug, options) => downloadExport(slug, 'html', options)
export const exportGedcom = (slug, options) => downloadExport(slug, 'gedcom', options)
export function previewImport(file) {
  const form = new FormData()
  form.append('file', file)
  return request('/api/import/preview', { method: 'POST', body: form }).then(j)
}
export function importTree(file, target, name) {
  const form = new FormData()
  form.append('file', file)
  form.append('target', target || '')
  form.append('name', name || '')
  return request('/api/import', { method: 'POST', body: form }).then(j)
}
export async function downloadDataBackup() {
  const response = await request('/api/backup')
  if (!response.ok) await j(response)
  return response.blob()
}
export const createWorkspace = (name) => post('/api/workspaces', { name })
export const deleteWorkspace = (slug) => request(`/api/workspaces/${slug}`, { method: 'DELETE' }).then(j)
export const getGraph = (slug) => request(`/api/workspaces/${slug}/graph`).then(j)
export const putGraph = (slug, graph) =>
  request(`/api/workspaces/${slug}/graph`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(graph),
  }).then(j)

export function uploadMedia(slug, file, folder = '') {
  const form = new FormData()
  form.append('file', file)
  if (folder) form.append('folder', folder)
  return request(`/api/workspaces/${slug}/media`, { method: 'POST', body: form }).then(j)
}

export const deleteMedia = (slug, path) =>
  request(`/api/workspaces/${slug}/media?path=${encodeURIComponent(path)}`, { method: 'DELETE' }).then(j)
