import type {
  AssetMeta,
  LocalTemplateMeta,
  MarketImportStatus,
  Scene2dMeta,
  DataFrame,
  Dataset,
  MarketDetail,
  MarketIcon,
  MarketIconCategory,
  MarketItem,
  ScreenDoc,
  ScreenMeta,
} from './types'

const BASE = '/api'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${BASE}${path}`, {
      headers: { 'Content-Type': 'application/json' },
      ...init,
    })
  } catch {
    throw new Error('连不上后端服务：请确认 npm run dev 正在运行（API 端口 3377）')
  }
  if (!res.ok) {
    let message = `请求失败 (${res.status})`
    try {
      const body = await res.json()
      if (body?.error) message = body.error
      else if (res.status >= 500) message = `后端服务异常 (${res.status})：请查看 npm run dev 的终端日志`
    } catch {
      if (res.status >= 500) message = `后端服务异常 (${res.status})：请查看 npm run dev 的终端日志`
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
  uploadAsset: (name: string, mime: string, data: string, source?: string) =>
    request<{ id: string; url: string }>('/assets', {
      method: 'POST',
      body: JSON.stringify({ name, mime, data, source }),
    }),
  listAssets: (limit = 120) => request<{ items: AssetMeta[]; total: number }>(`/assets?limit=${limit}`),
  importAsset: (url: string, source?: string) =>
    request<{ id: string; url: string; name: string; size: number; reused?: boolean }>('/assets/import', {
      method: 'POST',
      body: JSON.stringify({ url, source }),
    }),
  deleteAsset: (id: string) => request<{ ok: boolean }>(`/assets/${id}`, { method: 'DELETE' }),
  applyMarketTemplate: (id: string, name?: string) =>
    request<{ id: string; name: string; stats: Record<string, number> }>('/market/apply', {
      method: 'POST',
      body: JSON.stringify({ id, name }),
    }),
  getMarketDetail: (id: string) =>
    request<MarketDetail>('/market/detail', { method: 'POST', body: JSON.stringify({ id }) }),
  startMarketImport: (scope: 'icons' | 'templates' | 'all' = 'all') =>
    request<{ started: boolean; status: MarketImportStatus }>('/market/import-all', {
      method: 'POST',
      body: JSON.stringify({ scope }),
    }),
  marketImportStatus: () => request<MarketImportStatus>('/market/import-status'),
  assetStats: () => request<{ count: number; bytes: number; dir: string }>('/assets/stats'),
  listTemplatesLocal: (q = '', limit = 500) =>
    request<{ items: LocalTemplateMeta[]; total: number }>(`/templates?q=${encodeURIComponent(q)}&limit=${limit}`),
  applyTemplateLocal: (id: string, name?: string) =>
    request<{ id: string; name: string; stats: Record<string, number> }>(`/templates/${id}/apply`, {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  addScene2d: (input: string) =>
    request<{ id: string; name: string; nodes: number }>('/scenes2d/add', {
      method: 'POST',
      body: JSON.stringify({ input }),
    }),
  getScene2dDoc: (id: string) =>
    request<{ id: string; name: string; width: number; height: number; doc: ScreenDoc }>(`/scenes2d/${id}/doc`),
  listScenes2d: (q = '', limit = 200) =>
    request<{ items: Scene2dMeta[]; total: number }>(`/scenes2d?q=${encodeURIComponent(q)}&limit=${limit}`),
  applyScene2d: (id: string, name?: string) =>
    request<{ id: string; name: string; stats: Record<string, number> }>(`/scenes2d/${id}/apply`, {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  startImport2d: (scope: 'icons' | 'scenes' | 'templates' | 'images' | 'all' = 'all') =>
    request<{ started: boolean; status: MarketImportStatus }>('/market/import-2d', {
      method: 'POST',
      body: JSON.stringify({ scope }),
    }),
  import2dStatus: () => request<MarketImportStatus>('/market/import-2d-status'),
  listMarketIcons: (opts: { category?: string; keyword?: string; page?: number; pageSize?: number; refresh?: boolean } = {}) => {
    const q = new URLSearchParams()
    if (opts.category) q.set('category', opts.category)
    if (opts.keyword) q.set('keyword', opts.keyword)
    q.set('page', String(opts.page ?? 1))
    q.set('pageSize', String(opts.pageSize ?? 48))
    if (opts.refresh) q.set('refresh', '1')
    return request<{
      items: MarketIcon[]
      total: number
      page: number
      pageSize: number
      categories: MarketIconCategory[]
      fetchedAt: number
    }>(`/market/icons?${q}`)
  },
  listMarket: (refresh = false) =>
    request<{ items: MarketItem[]; total: number; fetchedAt: number; cached: boolean }>(
      `/market${refresh ? '?refresh=1' : ''}`
    ),
}
