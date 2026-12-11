import type { DataFrame, Dataset, ScreenDoc, ScreenMeta } from './types'

const BASE = '/api'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  })
  if (!res.ok) {
    let message = `请求失败 (${res.status})`
    try {
      const body = await res.json()
      if (body?.error) message = body.error
    } catch {
      /* ignore */
    }
    const err = new Error(message) as Error & { status?: number }
    err.status = res.status
    throw err
  }
  return res.json() as Promise<T>
}

export const api = {
  listScreens: () => request<{ items: ScreenMeta[] }>('/screens'),
  getScreen: (id: string) => request<ScreenMeta & { doc: ScreenDoc }>(`/screens/${id}`),
  createScreen: (body: { name: string; width?: number; height?: number; template?: 'blank' | 'demo' }) =>
    request<{ id: string; doc: ScreenDoc }>('/screens', { method: 'POST', body: JSON.stringify(body) }),
  saveScreen: (id: string, doc: ScreenDoc, version: number, thumbnail?: string) =>
    request<{ ok: boolean; version: number; updatedAt: string }>(`/screens/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ doc, version, thumbnail }),
    }),
  renameScreen: (id: string, name: string) =>
    request<{ ok: boolean }>(`/screens/${id}`, { method: 'PATCH', body: JSON.stringify({ name }) }),
  deleteScreen: (id: string) => request<{ ok: boolean }>(`/screens/${id}`, { method: 'DELETE' }),
  duplicateScreen: (id: string) => request<{ id: string }>(`/screens/${id}/duplicate`, { method: 'POST' }),

  listDatasets: () => request<{ items: Dataset[] }>('/datasets'),
  createDataset: (body: Partial<Dataset>) => request<{ id: string }>('/datasets', { method: 'POST', body: JSON.stringify(body) }),
  updateDataset: (id: string, body: Partial<Dataset>) =>
    request<{ ok: boolean }>(`/datasets/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteDataset: (id: string) => request<{ ok: boolean }>(`/datasets/${id}`, { method: 'DELETE' }),
  runDataset: (id: string) => request<DataFrame>(`/datasets/${id}/run`, { method: 'POST' }),
  query: (sql: string) => request<DataFrame>('/query', { method: 'POST', body: JSON.stringify({ sql }) }),
  listTables: () =>
    request<{ items: { name: string; rows: number; columns: { name: string; type: string }[] }[] }>('/meta/tables'),
  uploadAsset: (name: string, mime: string, data: string) =>
    request<{ id: string; url: string }>('/assets', { method: 'POST', body: JSON.stringify({ name, mime, data }) }),
}
