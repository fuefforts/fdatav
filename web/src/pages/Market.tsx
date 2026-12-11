import { useEffect, useMemo, useRef, useState } from 'react'
import type {
  AssetMeta,
  MarketDetail,
  MarketIcon,
  MarketIconCategory,
  MarketImportStatus,
  MarketItem,
  Scene2dMeta,
} from '../types'
import { api } from '../api'
import { goEditor, goList } from '../router'
import { Icon } from '../components/Icons'
import { ConfirmDialog } from '../components/ui'
import {
  assetIndex,
  fileNameOf,
  iconAssetName,
  iconDataUrl,
  iconSource,
  importIconToAssets,
  loadAutoImport,
  loadImportedMap,
  saveAutoImport,
  saveImportedMap,
  uniqueIconName,
} from '../lib/market'

/**
 * 素材市场：
 *  - 大屏模板：缩略图列表 + 详情（把模板里用到的设备图、背景图抽出来）
 *  - 设备图标：1460 个元件/设备 SVG 图标，按分类浏览，点一下进本地素材库
 * 全部经服务端代理（缓存），素材最终下载到本地 assets，不依赖外链。
 */

type Tab = 'screens' | 'scenes2d' | 'icons'

function relativeTime(iso: string): string {
  if (!iso) return ''
  const diff = Date.now() - new Date(iso).getTime()
  if (Number.isNaN(diff)) return ''
  if (diff < 86_400_000) return '今天更新'
  if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)} 天前更新`
  return new Date(iso).toLocaleDateString('zh-CN')
}

export function MarketPage() {
  const [tab, setTab] = useState<Tab>('screens')
  const [assets, setAssets] = useState<AssetMeta[]>([])
  const [stats, setStats] = useState<{ count: number; bytes: number; dir: string } | null>(null)
  const [job, setJob] = useState<MarketImportStatus | null>(null)
  const [error, setError] = useState('')
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const [screenCount, setScreenCount] = useState(0)
  const [iconCount, setIconCount] = useState(0)
  const [autoImport, setAutoImport] = useState<boolean>(loadAutoImport())

  const toggleAuto = (on: boolean) => {
    setAutoImport(on)
    saveAutoImport(on)
  }

  const loadAssets = async () => {
    try {
      const res = await api.listAssets(300)
      setAssets(res.items)
    } catch {
      /* 素材库读失败不影响浏览 */
    }
    try {
      setStats(await api.assetStats())
    } catch {
      /* 统计读失败也不影响 */
    }
  }

  const startPolling = () => {
    if (pollRef.current) clearInterval(pollRef.current)
    pollRef.current = setInterval(async () => {
      try {
        const st = await api.marketImportStatus()
        setJob(st)
        if (!st.running) {
          if (pollRef.current) clearInterval(pollRef.current)
          pollRef.current = null
          loadAssets()
        }
      } catch {
        /* 忽略轮询错误 */
      }
    }, 1500)
  }

  const startDownloadAll = async () => {
    try {
      const r = await api.startMarketImport('all')
      setJob(r.status)
      startPolling()
    } catch (err: any) {
      setError(err.message || '启动下载失败')
    }
  }

  useEffect(() => {
    loadAssets()
    api
      .marketImportStatus()
      .then((st) => {
        if (st.running) {
          setJob(st)
          startPolling()
        }
      })
      .catch(() => {})
    return () => {
      if (pollRef.current) clearInterval(pollRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    // 先拿一下图标总数，让头部统计一开始就有数（服务端有缓存，很便宜）
    api
      .listMarketIcons({ pageSize: 1 })
      .then((r) => setIconCount(r.categories.reduce((a, c) => a + c.count, 0)))
      .catch(() => {})
  }, [])

  return (
    <div className="list-page">
      <div className="list-header">
        <div className="brand">
          <div className="logo" />
          <span>DataV Studio</span>
        </div>
        <div style={{ flex: 1 }}>
          <h1>素材市场</h1>
          <div className="sub">
            大屏模板 {screenCount || '—'} 个 · 设备图标 {iconCount || '—'} 个 · 本地素材库 {stats?.count ?? assets.length} 张
            {stats ? `（${(stats.bytes / 1024 / 1024).toFixed(1)} MB，文件在 ${stats.dir.split('/').slice(-3).join('/')}）` : ''}
          </div>
        </div>
        <button
          className="btn"
          onClick={startDownloadAll}
          disabled={!!job?.running}
          title="把设备图标、模板缩略图、模板里的设备图全部下载到本地（文件存 data/assets，数据库只存索引）"
        >
          <Icon name="database" size={14} /> {job?.running ? '下载中…' : '全部下载到本地'}
        </button>
        <label className="auto-import" title="开启后：打开模板详情、翻图标页都会自动把素材下载到本地素材库">
          <input type="checkbox" checked={autoImport} onChange={(e) => toggleAuto(e.target.checked)} />
          自动导入素材
        </label>
        <button className="btn" onClick={goList}>
          <Icon name="arrowLeft" size={14} /> 返回大屏
        </button>
      </div>

      <div className="list-body">
        {job && (job.running || job.finishedAt) && (
          <div className="market-batch" style={{ marginBottom: 12 }}>
            {job.running ? <div className="spinner" /> : <Icon name="check" size={14} />}
            <span>{job.phase}</span>
            <span style={{ opacity: 0.7 }}>
              已处理 {job.done}
              {job.total ? ` / ${job.total}` : ''} · 新增 {job.added} · 跳过 {job.skipped} ·{' '}
              {(job.bytes / 1024 / 1024).toFixed(1)} MB
              {job.errors ? ` · 失败 ${job.errors}` : ''}
            </span>
            {job.lastError && !job.running && (
              <span style={{ color: 'var(--warn)', marginLeft: 'auto' }} title={job.lastError}>
                最后一个错误：{job.lastError.slice(0, 60)}
              </span>
            )}
          </div>
        )}

        <div className="seg" style={{ marginBottom: 14, maxWidth: 480 }}>
          <button className={tab === 'screens' ? 'active' : ''} onClick={() => setTab('screens')}>
            大屏模板
          </button>
          <button className={tab === 'scenes2d' ? 'active' : ''} onClick={() => setTab('scenes2d')}>
            2D 场景
          </button>
          <button className={tab === 'icons' ? 'active' : ''} onClick={() => setTab('icons')}>
            设备图标
          </button>
        </div>

        {tab === 'screens' ? (
          <ScreensTab onTotal={setScreenCount} onImported={loadAssets} auto={autoImport} />
        ) : tab === 'scenes2d' ? (
          <Scenes2dTab onImported={loadAssets} />
        ) : (
          <IconsTab onTotal={setIconCount} onImported={loadAssets} auto={autoImport} />
        )}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ *
 * 大屏模板
 * ------------------------------------------------------------------ */

function ScreensTab({
  onTotal,
  onImported,
  auto,
}: {
  onTotal: (n: number) => void
  onImported: () => void
  auto: boolean
}) {
  const [items, setItems] = useState<(MarketItem & { local?: boolean })[]>([])
  const [total, setTotal] = useState(0)
  const [fetchedAt, setFetchedAt] = useState(0)
  const [cached, setCached] = useState(false)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [keyword, setKeyword] = useState('')
  const [category, setCategory] = useState('全部')
  const [imported, setImported] = useState<Record<string, boolean>>(loadImportedMap)
  const [busy, setBusy] = useState<Record<string, 'working' | 'error'>>({})
  const [batch, setBatch] = useState<null | { running: boolean; done: number; total: number }>(null)
  const [detailId, setDetailId] = useState<string | null>(null)
  const [applying, setApplying] = useState<string | null>(null)
  const [localTotal, setLocalTotal] = useState(0)
  const [syncJob, setSyncJob] = useState<MarketImportStatus | null>(null)
  const syncPoll = useRef<ReturnType<typeof setInterval> | null>(null)

  const applyTemplate = async (item: { id: string; name: string; local?: boolean }) => {
    setApplying(item.id)
    setError('')
    try {
      const res = item.local ? await api.applyTemplateLocal(item.id, item.name) : await api.applyMarketTemplate(item.id, item.name)
      goEditor(res.id)
    } catch (err: any) {
      setError(err.message || '应用模板失败')
      setApplying(null)
    }
  }

  /** 把 113 个大屏模板拉到本地库（参考站停站也能用） */
  const syncTemplates = async () => {
    setError('')
    try {
      const r = await api.startImport2d('templates')
      setSyncJob(r.status)
      if (syncPoll.current) clearInterval(syncPoll.current)
      syncPoll.current = setInterval(async () => {
        try {
          const st = await api.import2dStatus()
          setSyncJob(st)
          if (!st.running) {
            if (syncPoll.current) clearInterval(syncPoll.current)
            syncPoll.current = null
            load(false)
          }
        } catch {
          /* ignore */
        }
      }, 1500)
    } catch (err: any) {
      setError(err.message || '同步失败')
    }
  }

  const load = async (refresh = false) => {
    refresh ? setRefreshing(true) : setLoading(true)
    try {
      // 本地库优先：参考站即使关站也不影响
      const local = await api.listTemplatesLocal('', 500)
      setLocalTotal(local.total)
      if (local.total > 0) {
        const mapped = local.items.map((t) => ({
          id: t.id,
          name: t.name,
          image: t.image,
          category: t.category,
          view: t.views,
          star: t.stars,
          ownerName: t.owner,
          updatedAt: t.updatedAt,
          local: true,
        }))
        setItems(mapped)
        setTotal(mapped.length)
        onTotal(mapped.length)
        setFetchedAt(Date.now())
        setCached(true)
        setError('')
        return
      }
      const res = await api.listMarket(refresh)
      setItems(res.items)
      setTotal(res.total)
      onTotal(res.items.length)
      setFetchedAt(res.fetchedAt)
      setCached(res.cached)
      setError('')
    } catch (err: any) {
      setError(err.message || '素材源读取失败')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    load(false)
  }, [])

  const categories = useMemo(() => {
    const set = new Set<string>()
    for (const it of items) if (it.category) set.add(it.category)
    return ['全部', ...Array.from(set)]
  }, [items])

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase()
    return items.filter((it) => {
      if (category !== '全部' && it.category !== category) return false
      if (!kw) return true
      return it.name.toLowerCase().includes(kw) || it.ownerName.toLowerCase().includes(kw) || it.id.includes(kw)
    })
  }, [items, category, keyword])

  const markImported = (ids: string[]) => {
    const next = { ...imported }
    for (const id of ids) next[id] = true
    setImported(next)
    saveImportedMap(next)
  }

  const importOne = async (item: MarketItem): Promise<boolean> => {
    setBusy((b) => ({ ...b, [item.id]: 'working' }))
    try {
      await api.importAsset(item.image)
      markImported([item.id])
      setBusy((b) => ({ ...b, [item.id]: undefined as any }))
      onImported()
      return true
    } catch (err: any) {
      setBusy((b) => ({ ...b, [item.id]: 'error' }))
      setError(err.message || '导入失败')
      return false
    }
  }

  const pending = filtered.filter((it) => !imported[it.id])
  const batchTargets = pending.slice(0, 20)

  const runBatch = async () => {
    setBatch({ running: true, done: 0, total: batchTargets.length })
    let done = 0
    for (const it of batchTargets) {
      await importOne(it)
      done += 1
      setBatch({ running: true, done, total: batchTargets.length })
    }
    setBatch(null)
    onImported()
  }

  return (
    <>
      <div className="market-toolbar">
        <div className="market-search">
          <Icon name="search" size={13} />
          <input
            className="input"
            placeholder="搜索模板名称 / 作者 / ID"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
          />
        </div>
        <button className="btn sm ghost" onClick={() => load(true)} disabled={refreshing} title="刷新本地模板库">
          <Icon name="refresh" size={12} /> {refreshing ? '刷新中…' : '刷新'}
        </button>
        <button
          className="btn sm"
          onClick={syncTemplates}
          disabled={!!syncJob?.running}
          title="把参考站的大屏模板和素材全部存到本地（参考站关站也不影响）"
        >
          <Icon name="database" size={12} />{' '}
          {syncJob?.running ? `同步中… ${syncJob.done}/${syncJob.total}` : `同步模板到本地${localTotal ? `（已存 ${localTotal}）` : ''}`}
        </button>
        <div style={{ flex: 1 }} />
        <button
          className="btn sm"
          onClick={() => setBatch({ running: false, done: 0, total: batchTargets.length })}
          disabled={!batchTargets.length}
          title="把当前筛选里还没导入的前 20 张缩略图下载到本地素材库"
        >
          <Icon name="database" size={12} /> 批量导入缩略图（{batchTargets.length}）
        </button>
      </div>

      <div className="market-chipbar">
        {categories.map((c) => (
          <button key={c} className={`market-chip ${category === c ? 'active' : ''}`} onClick={() => setCategory(c)}>
            {c}
            <span className="count">{c === '全部' ? items.length : items.filter((i) => i.category === c).length}</span>
          </button>
        ))}
      </div>

      {error && (
        <div className="error-text" style={{ marginBottom: 12 }}>
          {error}
        </div>
      )}

      {batch?.running && (
        <div className="market-batch">
          <div className="spinner" />
          正在导入 {batch.done} / {batch.total} …
        </div>
      )}

      {loading ? (
        <div className="loading-page">
          <div className="spinner" />
          正在读取素材市场…
        </div>
      ) : filtered.length ? (
        <div className="market-grid">
          {filtered.map((it) => {
            const state = busy[it.id]
            const done = imported[it.id]
            return (
              <div className="market-card" key={it.id + it.image}>
                <a className="market-thumb" href={it.image} target="_blank" rel="noreferrer" title="查看原图">
                  <img src={it.image} alt={it.name} loading="lazy" />
                </a>
                <div className="market-body">
                  <div className="market-name" title={it.name}>
                    {it.name}
                  </div>
                  <div className="market-meta">
                    <span className="tag">{it.category || '未分类'}</span>
                    <span>浏览 {it.view.toLocaleString()}</span>
                    {it.star ? <span>收藏 {it.star}</span> : null}
                  </div>
                  <div className="market-meta">
                    <span>{it.ownerName ? `作者 ${it.ownerName}` : '匿名'}</span>
                    <span>{relativeTime(it.updatedAt)}</span>
                  </div>
                  <div className="market-actions">
                    <button
                      className="btn sm primary"
                      onClick={() => applyTemplate(it)}
                      disabled={applying === it.id}
                      title="把整屏模板转换成我们的大屏并打开编辑"
                    >
                      <Icon name="play" size={12} /> {applying === it.id ? '应用中…' : '一键应用'}
                    </button>
                    <button className="btn sm" onClick={() => setDetailId(it.id)} title="看详情、抽取里面的设备图">
                      <Icon name="search" size={12} /> 详情
                    </button>
                    <button
                      className={`btn sm ${done ? '' : 'primary'}`}
                      onClick={() => importOne(it)}
                      disabled={!!state || done}
                      title={done ? '缩略图已在本地素材库' : '把缩略图下载到本地素材库'}
                    >
                      {done ? (
                        <>
                          <Icon name="check" size={12} /> 已入库
                        </>
                      ) : state === 'working' ? (
                        '导入中…'
                      ) : state === 'error' ? (
                        '重试'
                      ) : (
                        <>
                          <Icon name="image" size={12} /> 缩略图
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="empty-market">
          <Icon name="image" size={28} />
          <div>没有匹配的模板</div>
          <div className="hint">换个关键词，或点「刷新」重新拉取。</div>
        </div>
      )}

      {fetchedAt ? (
        <div className="market-foot-hint">
          数据{fetchedAt && cached ? '缓存' : '更新'}于 {new Date(fetchedAt).toLocaleTimeString('zh-CN')} · 点「详情」可以看到模板里用到的全部设备图
        </div>
      ) : null}

      {batch && !batch.running && (
        <ConfirmDialog
          title="批量导入缩略图"
          message={
            <>
              将把当前筛选里还没导入的 <b>{batchTargets.length}</b> 张缩略图下载到本地素材库（最多 20 张）。
            </>
          }
          confirmText={`开始导入 ${batchTargets.length} 张`}
          onConfirm={runBatch}
          onClose={() => setBatch(null)}
        />
      )}

      {detailId && (
        <TemplateDetail
          id={detailId}
          auto={auto}
          applying={applying === detailId}
          onApply={() => {
            const it = items.find((x) => x.id === detailId)
            if (it) applyTemplate(it)
          }}
          onClose={() => setDetailId(null)}
          onImported={() => {
            onImported()
          }}
        />
      )}
    </>
  )
}

/* ------------------------------------------------------------------ *
 * 模板详情（抽设备图）
 * ------------------------------------------------------------------ */

function TemplateDetail({
  id,
  auto,
  applying,
  onApply,
  onClose,
  onImported,
}: {
  id: string
  auto: boolean
  applying: boolean
  onApply: () => void
  onClose: () => void
  onImported: () => void
}) {
  const [detail, setDetail] = useState<MarketDetail | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<Record<string, 'working' | 'done' | 'error'>>({})
  const [allRunning, setAllRunning] = useState<null | { done: number; total: number }>(null)
  const [autoState, setAutoState] = useState<null | { done: number; total: number }>(null)
  const autoStarted = useRef(false)

  useEffect(() => {
    let alive = true
    api
      .getMarketDetail(id)
      .then((d) => alive && setDetail(d))
      .catch((err: any) => alive && setError(err.message || '详情读取失败'))
    return () => {
      alive = false
    }
  }, [id])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  /** 打开就标出哪些素材本地已经有（不看自动导入开关） */
  useEffect(() => {
    if (!detail) return
    let alive = true
    ;(async () => {
      const idx = await assetIndex()
      if (!alive) return
      const marks: Record<string, 'done'> = {}
      for (const img of detail.images) {
        if (idx.sources.has(img.url) || idx.names.has(fileNameOf(img.url))) marks[img.url] = 'done'
      }
      if (Object.keys(marks).length) setBusy((b) => ({ ...b, ...marks }))
    })()
    return () => {
      alive = false
    }
  }, [detail])

  /** 默认自动把模板里的素材图全部导入本地素材库（已有的跳过） */
  useEffect(() => {
    if (!detail || !auto || autoStarted.current) return
    autoStarted.current = true
    void autoImportAll()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail, auto])

  const autoImportAll = async () => {
    if (!detail) return
    const idx = await assetIndex()
    const has = (url: string) => idx.sources.has(url) || idx.names.has(fileNameOf(url))
    const already = detail.images.filter((img) => has(img.url))
    if (already.length) {
      setBusy((b) => {
        const n = { ...b }
        for (const img of already) n[img.url] = 'done'
        return n
      })
    }
    const todo = detail.images.filter((img) => !has(img.url))
    if (!todo.length) return
    setAutoState({ done: 0, total: todo.length })
    let done = 0
    for (const img of todo) {
      setBusy((b) => ({ ...b, [img.url]: 'working' }))
      try {
        await api.importAsset(img.url, img.url)
        setBusy((b) => ({ ...b, [img.url]: 'done' }))
      } catch {
        setBusy((b) => ({ ...b, [img.url]: 'error' }))
      }
      done += 1
      setAutoState({ done, total: todo.length })
      onImported()
    }
    setAutoState(null)
  }

  const importImage = async (url: string) => {
    setBusy((b) => ({ ...b, [url]: 'working' }))
    try {
      await api.importAsset(url)
      setBusy((b) => ({ ...b, [url]: 'done' }))
      onImported()
      return true
    } catch {
      setBusy((b) => ({ ...b, [url]: 'error' }))
      return false
    }
  }

  const importAll = async () => {
    if (!detail) return
    const list = detail.images.filter((img) => busy[img.url] !== 'done')
    setAllRunning({ done: 0, total: list.length })
    let done = 0
    for (const img of list) {
      await importImage(img.url)
      done += 1
      setAllRunning({ done, total: list.length })
    }
    setAllRunning(null)
  }

  const pendingCount = detail ? detail.images.filter((i) => busy[i.url] !== 'done').length : 0

  return (
    <div className="modal-mask" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ width: 'min(1040px, 94vw)' }}>
        <div className="modal-head">
          <Icon name="image" size={18} />
          <h3>{detail?.name || '模板详情'}</h3>
          {detail && <span className="chip">{detail.category || '未分类'}</span>}
          {detail?.cached && <span className="chip">缓存</span>}
          <button className="icon-btn" onClick={onClose} title="关闭">
            <Icon name="close" size={16} />
          </button>
        </div>

        <div className="modal-body">
          {error && <div className="error-text">{error}</div>}
          {!detail && !error && <div className="hint">正在拉取模板详情…</div>}

          {detail && (
            <div className="detail-layout">
              <div className="detail-preview">
                <a href={detail.image} target="_blank" rel="noreferrer" title="查看大图">
                  <img src={detail.image} alt={detail.name} />
                </a>
                <div className="market-meta" style={{ marginTop: 8 }}>
                  <span>{detail.width} × {detail.height}</span>
                  <span>{detail.stats.pens} 个元素</span>
                  <span>{detail.stats.withImage} 个带图</span>
                  {detail.ownerName ? <span>作者 {detail.ownerName}</span> : null}
                  <span>{relativeTime(detail.updatedAt)}</span>
                </div>
              </div>

              <div className="detail-assets">
                <div className="section-title" style={{ padding: 0, border: 'none' }}>
                  <span>模板里的素材 · {detail.stats.images} 张</span>
                  <div className="actions">
                    <button className="btn sm primary" onClick={importAll} disabled={!!allRunning || !pendingCount}>
                      {allRunning ? `导入中 ${allRunning.done}/${allRunning.total}` : `全部导入素材库（${pendingCount}）`}
                    </button>
                  </div>
                </div>
                <div className="hint" style={{ marginBottom: 8 }}>
                  下面是从这个模板里抽出来的设备图 / 底图（含用量），{auto ? '已自动全部导入本地素材库。' : '导入后就能用在拓扑节点、图片组件和画布背景里。'}
                </div>
                {autoState && (
                  <div className="market-batch" style={{ marginBottom: 8 }}>
                    <div className="spinner" />
                    自动导入素材 {autoState.done} / {autoState.total} …
                  </div>
                )}
                <div className="detail-image-grid">
                  {detail.images.map((img) => {
                    const state = busy[img.url]
                    return (
                      <div className="detail-image" key={img.url}>
                        <div className="thumb">
                          <img src={img.url} alt={img.name} loading="lazy" />
                        </div>
                        <div className="meta">
                          <div className="name" title={img.url}>
                            {img.name || '未命名'}
                          </div>
                          <div className="sub">
                            {img.kind} · 用 {img.count} 次
                          </div>
                        </div>
                        <button
                          className="btn sm"
                          onClick={() => importImage(img.url)}
                          disabled={state === 'working' || state === 'done'}
                        >
                          {state === 'done' ? (
                            <>
                              <Icon name="check" size={12} /> 已入库
                            </>
                          ) : state === 'working' ? (
                            '导入中…'
                          ) : state === 'error' ? (
                            '重试'
                          ) : (
                            '导入'
                          )}
                        </button>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="modal-foot">
          <button
            className="btn primary"
            onClick={() => onApply()}
            disabled={applying}
            style={{ marginRight: 'auto' }}
          >
            <Icon name="play" size={13} /> {applying ? '正在应用…' : '一键应用到大屏'}
          </button>
          <button className="btn" onClick={onClose}>
            关闭
          </button>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ *
 * 2D 场景（2d.le5le.com 的场景库，已全量同步到本地 MySQL）
 * ------------------------------------------------------------------ */

function Scenes2dTab({ onImported }: { onImported: () => void }) {
  const [items, setItems] = useState<Scene2dMeta[]>([])
  const [q, setQ] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [applying, setApplying] = useState<string | null>(null)
  const [job, setJob] = useState<MarketImportStatus | null>(null)
  const [addUrl, setAddUrl] = useState('')
  const [adding, setAdding] = useState(false)
  const [addMsg, setAddMsg] = useState('')
  const poll = useRef<ReturnType<typeof setInterval> | null>(null)

  const load = async (keyword = q) => {
    try {
      const res = await api.listScenes2d(keyword, 300)
      setItems(res.items)
      setError('')
    } catch (err: any) {
      setError(err.message || '读取失败')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load('')
    api
      .import2dStatus()
      .then((st) => {
        if (st.running) setJob(st)
      })
      .catch(() => {})
    return () => {
      if (poll.current) clearInterval(poll.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const t = setTimeout(() => load(q), 300)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  const startPoll = () => {
    if (poll.current) clearInterval(poll.current)
    poll.current = setInterval(async () => {
      try {
        const st = await api.import2dStatus()
        setJob(st)
        if (!st.running) {
          if (poll.current) clearInterval(poll.current)
          poll.current = null
          load(q)
          onImported()
        }
      } catch {
        /* ignore */
      }
    }, 1500)
  }

  const sync = async () => {
    setError('')
    try {
      const r = await api.startImport2d('all')
      setJob(r.status)
      startPoll()
    } catch (err: any) {
      setError(err.message || '同步失败')
    }
  }

  const addScene = async () => {
    const raw = addUrl.trim()
    if (!raw) return
    setAdding(true)
    setError('')
    setAddMsg('')
    try {
      const meta = await api.addScene2d(raw)
      setAddMsg(`已添加：${meta.name}（${meta.nodes} 个元素）`)
      setAddUrl('')
      await load(q)
      onImported()
    } catch (err: any) {
      setError(err.message || '添加失败')
    } finally {
      setAdding(false)
    }
  }

  const apply = async (it: Scene2dMeta) => {
    setApplying(it.id)
    setError('')
    try {
      const res = await api.applyScene2d(it.id, it.name)
      goEditor(res.id)
    } catch (err: any) {
      setError(err.message || '应用失败')
      setApplying(null)
    }
  }

  return (
    <>
      <div className="market-toolbar" style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 14 }}>
        <input
          className="input"
          style={{ maxWidth: 300 }}
          placeholder="搜索 2D 场景名称 / 分类"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <button className="btn" onClick={() => load(q)}>
          <Icon name="refresh" size={13} /> 刷新
        </button>
        <button className="btn" onClick={sync} disabled={!!job?.running}>
          <Icon name="database" size={13} /> {job?.running ? '同步中…' : '同步 2D 资源库'}
        </button>
        <div className="row" style={{ gap: 6, marginLeft: 'auto' }}>
          <input
            className="input"
            style={{ width: 280 }}
            placeholder="粘贴 2d.le5le.com 场景链接 / ID，添加单个场景"
            value={addUrl}
            onChange={(e) => setAddUrl(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addScene()}
          />
          <button className="btn sm" onClick={addScene} disabled={adding || !addUrl.trim()}>
            <Icon name="plus" size={12} /> {adding ? '拉取中…' : '添加场景'}
          </button>
        </div>
        <span style={{ color: 'var(--sub)', fontSize: 12 }}>本地已存 {items.length} 个</span>
      </div>

      {job && (job.running || job.finishedAt) && (
        <div className="market-batch" style={{ marginBottom: 12 }}>
          {job.running ? <div className="spinner" /> : <Icon name="check" size={14} />}
          <span>{job.phase}</span>
          <span style={{ opacity: 0.7 }}>
            {job.done}
            {job.total ? ` / ${job.total}` : ''} · 新增 {job.added}
            {job.errors ? ` · 失败 ${job.errors}` : ''}
          </span>
        </div>
      )}

      {error && <div className="error-text" style={{ marginBottom: 12 }}>{error}</div>}
      {addMsg && <div className="hint" style={{ marginBottom: 12, color: 'var(--accent)' }}>{addMsg}</div>}

      {loading ? (
        <div className="loading-page">
          <div className="spinner" />
          正在读取本地 2D 场景…
        </div>
      ) : items.length === 0 ? (
        <div className="empty-hint" style={{ padding: 40 }}>
          本地还没有 2D 场景，点「同步 2D 资源库」把 2d.le5le.com 的场景和图标全部拉下来。
        </div>
      ) : (
        <div className="card-grid">
          {items.map((it) => (
            <div className="screen-card" key={it.id}>
              <div className="screen-thumb">
                {it.preview ? <img src={it.preview} alt={it.name} loading="lazy" /> : <div className="thumb-empty" />}
              </div>
              <div className="screen-meta">
                <div className="screen-name">{it.name}</div>
                <div className="screen-sub">
                  {it.category || '2D 场景'} · {it.width}×{it.height} · {it.nodes} 个元素
                </div>
                <div className="screen-foot">
                  <span>{it.views} 浏览 · {it.stars} 收藏</span>
                </div>
              </div>
              <div className="market-actions">
                <button className="btn sm primary" onClick={() => apply(it)} disabled={applying === it.id}>
                  <Icon name="play" size={12} /> {applying === it.id ? '应用中…' : '一键应用'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  )
}

/* ------------------------------------------------------------------ *
 * 设备图标
 * ------------------------------------------------------------------ */

function IconsTab({
  onTotal,
  onImported,
  auto,
}: {
  onTotal: (n: number) => void
  onImported: () => void
  auto: boolean
}) {
  const [items, setItems] = useState<MarketIcon[]>([])
  const [categories, setCategories] = useState<MarketIconCategory[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [category, setCategory] = useState('all')
  const [keyword, setKeyword] = useState('')
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')
  const [imported, setImported] = useState<Record<string, boolean>>({})
  const [busy, setBusy] = useState<Record<string, 'working' | 'error'>>({})
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const processed = useRef<Set<string>>(new Set())
  const [autoState, setAutoState] = useState<null | { done: number; total: number }>(null)
  const PAGE_SIZE = 48

  const load = async (opts: { page?: number; append?: boolean; cat?: string; kw?: string; refresh?: boolean } = {}) => {
    const p = opts.page ?? 1
    const cat = opts.cat ?? category
    const kw = opts.kw ?? keyword
    opts.append ? setLoadingMore(true) : setLoading(true)
    try {
      const res = await api.listMarketIcons({ category: cat === 'all' ? '' : cat, keyword: kw, page: p, pageSize: PAGE_SIZE, refresh: opts.refresh })
      setItems((prev) => (opts.append ? [...prev, ...res.items] : res.items))
      setCategories(res.categories)
      setTotal(res.total)
      setPage(p)
      onTotal(res.categories.reduce((a, c) => a + c.count, 0))
      setError('')
    } catch (err: any) {
      setError(err.message || '图标库读取失败')
    } finally {
      setLoading(false)
      setLoadingMore(false)
    }
  }

  useEffect(() => {
    load({ page: 1 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** 标出当前页里已经在素材库中的图标 */
  useEffect(() => {
    if (!items.length) return
    let alive = true
    ;(async () => {
      const idx = await assetIndex()
      if (!alive) return
      const marks: Record<string, boolean> = {}
      for (const ic of items) {
        if (idx.sources.has(iconSource(ic))) marks[ic.id] = true
      }
      if (Object.keys(marks).length) setImported((prev) => ({ ...prev, ...marks }))
    })()
    return () => {
      alive = false
    }
  }, [items])

  /** 默认自动把当前页图标收进素材库（同一图标只导一次） */
  useEffect(() => {
    if (!auto || loading || !items.length) return
    void autoImportPage(items)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, auto, loading])

  const autoImportPage = async (list: MarketIcon[]) => {
    const fresh = list.filter((ic) => !processed.current.has(ic.id))
    if (!fresh.length) return
    for (const ic of fresh) processed.current.add(ic.id)
    const idx = await assetIndex()
    const todo = fresh.filter((ic) => !idx.sources.has(iconSource(ic)))
    if (!todo.length) return
    setAutoState({ done: 0, total: todo.length })
    let done = 0
    for (const ic of todo) {
      try {
        const taken = idx.names.has(iconAssetName(ic).toLowerCase())
        await importIconToAssets(ic, taken ? uniqueIconName(ic) : undefined)
        setImported((prev) => ({ ...prev, [ic.id]: true }))
      } catch {
        /* 单个图标失败不影响其它 */
      }
      done += 1
      setAutoState({ done, total: todo.length })
      onImported()
    }
    setAutoState(null)
  }

  const changeKeyword = (v: string) => {
    setKeyword(v)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => load({ page: 1, kw: v, cat: category }), 350)
  }

  const changeCategory = (key: string) => {
    setCategory(key)
    load({ page: 1, cat: key, kw: keyword })
  }

  const importIcon = async (icon: MarketIcon) => {
    setBusy((b) => ({ ...b, [icon.id]: 'working' }))
    try {
      await importIconToAssets(icon)
      setImported((prev) => ({ ...prev, [icon.id]: true }))
      setBusy((b) => {
        const n = { ...b }
        delete n[icon.id]
        return n
      })
      onImported()
    } catch (err: any) {
      setBusy((b) => ({ ...b, [icon.id]: 'error' }))
      setError(err.message || '导入失败')
    }
  }

  return (
    <>
      <div className="market-toolbar">
        <div className="market-search">
          <Icon name="search" size={13} />
          <input
            className="input"
            placeholder="搜索图标名称，例如 pump / 电容 / switch"
            value={keyword}
            onChange={(e) => changeKeyword(e.target.value)}
          />
        </div>
        <button className="btn sm ghost" onClick={() => load({ page: 1, refresh: true })} title="刷新图标源">
          <Icon name="refresh" size={12} /> 刷新
        </button>
        <div style={{ flex: 1 }} />
        <div className="hint">
          共 {total} 个图标 · {auto ? '当前页会自动导入素材库' : '点一下即转成 SVG 存进本地素材库'}
        </div>
      </div>

      <div className="market-chipbar">
        <button className={`market-chip ${category === 'all' ? 'active' : ''}`} onClick={() => changeCategory('all')}>
          全部
          <span className="count">{categories.reduce((a, c) => a + c.count, 0)}</span>
        </button>
        {categories.map((c) => (
          <button
            key={c.key}
            className={`market-chip ${category === c.key ? 'active' : ''}`}
            onClick={() => changeCategory(c.key)}
          >
            {c.label}
            <span className="count">{c.count}</span>
          </button>
        ))}
      </div>

      {error && (
        <div className="error-text" style={{ marginBottom: 12 }}>
          {error}
        </div>
      )}

      {autoState && (
        <div className="market-batch" style={{ marginBottom: 10 }}>
          <div className="spinner" />
          自动导入当前页图标 {autoState.done} / {autoState.total} …
        </div>
      )}

      {loading ? (
        <div className="loading-page">
          <div className="spinner" />
          正在读取图标库…
        </div>
      ) : items.length ? (
        <>
          <div className="icon-grid">
            {items.map((ic) => {
              const state = busy[ic.id]
              const done = imported[ic.id]
              return (
                <div className="icon-card" key={ic.id} title={ic.fullname}>
                  <div className="icon-preview">
                    <img src={iconDataUrl(ic.svg) || ic.image} alt={ic.name} loading="lazy" />
                  </div>
                  <div className="icon-name">{ic.name}</div>
                  <button
                    className={`btn sm ${done ? '' : 'ghost'}`}
                    onClick={() => importIcon(ic)}
                    disabled={!!state || done}
                  >
                    {done ? (
                      <>
                        <Icon name="check" size={11} /> 已入库
                      </>
                    ) : state === 'working' ? (
                      '导入中…'
                    ) : state === 'error' ? (
                      '重试'
                    ) : (
                      '导入'
                    )}
                  </button>
                </div>
              )
            })}
          </div>
          {page * PAGE_SIZE < total && (
            <div style={{ textAlign: 'center', marginTop: 16 }}>
              <button className="btn" onClick={() => load({ page: page + 1, append: true })} disabled={loadingMore}>
                {loadingMore ? '加载中…' : `加载更多（已 ${items.length} / ${total}）`}
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="empty-market">
          <Icon name="shapes" size={28} />
          <div>没有匹配的图标</div>
          <div className="hint">换个分类或关键词试试。</div>
        </div>
      )}
    </>
  )
}
