import express from 'express'
import { DB_NAME, MYSQL_CONFIG, db, initSchema, pool, seedDemoTables, listUserTables } from './db.js'
import { buildDemoDoc, buildBlankDoc, buildDemoDatasets } from './demo.js'
import { runDataset, runSql, listTables, HttpError } from './query.js'
import { convertTemplate } from './convert.js'
import {
  ASSETS_DIR,
  assetStats,
  deleteAssetFile,
  migrateAssetsToFiles,
  readAssetBuffer,
  writeAssetFile,
} from './assets.js'
import { importAll, importStatus } from './importer.js'
import { addScene2d, getScene2dDoc, getScene2dRaw, getTemplateRawLocal, import2d, import2dStatus, listScenes2d, listTemplates } from './scenes2d.js'

// 兜底：单个请求/连接出问题不要把整个 API 带走（本地开发时很重要）
process.on('unhandledRejection', (err) => console.error('[unhandledRejection]', err))
process.on('uncaughtException', (err) => console.error('[uncaughtException]', err))
pool.on('error', (err) => console.error('[mysql]', err?.message || err))

const app = express()
const PORT = Number(process.env.API_PORT || 3377)

app.use(express.json({ limit: '24mb' }))

app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  if (req.method === 'OPTIONS') return res.sendStatus(204)
  next()
})

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)

await initSchema()
await seedDemoTables()
// 兼容老的 SQLite blob 数据（新库里没有，跑一次空转）
try {
  await migrateAssetsToFiles((msg) => console.log(`  ${msg}`))
} catch (err) {
  console.error('素材迁移失败:', err.message)
}

/* ------------------------------------------------------------------ *
 * 种子数据:首次启动时写入演示大屏与数据集
 * ------------------------------------------------------------------ */

async function bootstrapDemo() {
  const screenCount = await db.prepare(`SELECT COUNT(*) AS c FROM screens`).get()
  const now = new Date().toISOString()

  if (Number(screenCount?.c ?? 0) === 0) {
    const demoId = 'sc_demo_park'
    const demoDoc = buildDemoDoc(demoId)
    await db
      .prepare(
        `INSERT INTO screens (id, name, width, height, doc, version, thumbnail, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?)`
      )
      .run(demoId, demoDoc.name, demoDoc.width, demoDoc.height, JSON.stringify(demoDoc), 1, null, now, now)

    const blankId = 'sc_blank'
    const blankDoc = buildBlankDoc(blankId, '空白大屏')
    await db
      .prepare(
        `INSERT INTO screens (id, name, width, height, doc, version, thumbnail, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?)`
      )
      .run(blankId, blankDoc.name, blankDoc.width, blankDoc.height, JSON.stringify(blankDoc), 1, null, now, now)
  }

  const dsCount = await db.prepare(`SELECT COUNT(*) AS c FROM datasets`).get()
  if (Number(dsCount?.c ?? 0) === 0) {
    const ins = db.prepare(
      `INSERT INTO datasets (id, name, description, type, \`sql\`, sim, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?)`
    )
    for (const d of buildDemoDatasets()) {
      await ins.run(d.id, d.name, d.description, d.type, d.sql ?? null, d.sim ? JSON.stringify(d.sim) : null, d.createdAt, d.updatedAt)
    }
  }
}
await bootstrapDemo()

/* ------------------------------------------------------------------ *
 * 大屏
 * ------------------------------------------------------------------ */

const screenMeta = (row) => {
  let doc = null
  try {
    doc = JSON.parse(row.doc)
  } catch {
    doc = { layers: [] }
  }
  const layers = doc.layers || []
  return {
    id: row.id,
    name: row.name,
    width: row.width,
    height: row.height,
    version: row.version,
    thumbnail: row.thumbnail,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    layerCount: layers.length,
    nodeCount: layers.reduce((acc, l) => acc + (l.nodes?.length || 0), 0),
  }
}

app.get('/api/health', (req, res) => {
  res.json({ ok: true, db: 'mysql', database: DB_NAME, time: new Date().toISOString() })
})

app.get('/api/screens', wrap(async (req, res) => {
  const rows = await db.prepare(`SELECT * FROM screens ORDER BY updated_at DESC`).all()
  res.json({ items: rows.map(screenMeta) })
}))

app.post('/api/screens', wrap(async (req, res) => {
  const { name = '未命名大屏', width = 1920, height = 1080, template = 'blank' } = req.body || {}
  const id = `sc_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
  const doc = template === 'demo' ? buildDemoDoc(id, name) : buildBlankDoc(id, name)
  doc.width = Number(width) || 1920
  doc.height = Number(height) || 1080
  doc.name = name
  const now = new Date().toISOString()
  await db
    .prepare(
      `INSERT INTO screens (id, name, width, height, doc, version, thumbnail, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?)`
    )
    .run(id, name, doc.width, doc.height, JSON.stringify(doc), 1, null, now, now)
  res.status(201).json({ id, doc })
}))

app.get('/api/screens/:id', wrap(async (req, res, next) => {
  const row = await db.prepare(`SELECT * FROM screens WHERE id = ?`).get(req.params.id)
  if (!row) return next(new HttpError(404, '大屏不存在'))
  res.json({ ...row, doc: JSON.parse(row.doc) })
}))

app.put('/api/screens/:id', wrap(async (req, res, next) => {
  const row = await db.prepare(`SELECT * FROM screens WHERE id = ?`).get(req.params.id)
  if (!row) return next(new HttpError(404, '大屏不存在'))
  const { doc, version, thumbnail } = req.body || {}
  if (!doc) return next(new HttpError(400, '缺少 doc'))
  // 乐观锁:客户端版本落后时拒绝,避免多标签页互相覆盖
  if (typeof version === 'number' && version !== row.version) {
    return next(new HttpError(409, `版本冲突:服务端为 v${row.version},提交的是 v${version}。请刷新后重试`))
  }
  const nextVersion = row.version + 1
  const now = new Date().toISOString()
  await db.prepare(
    `UPDATE screens SET name = ?, width = ?, height = ?, doc = ?, version = ?, thumbnail = COALESCE(?, thumbnail), updated_at = ? WHERE id = ?`
  ).run(
    doc.name ?? row.name,
    doc.width ?? row.width,
    doc.height ?? row.height,
    JSON.stringify(doc),
    nextVersion,
    thumbnail ?? null,
    now,
    req.params.id
  )
  res.json({ ok: true, version: nextVersion, updatedAt: now })
}))

app.patch('/api/screens/:id', wrap(async (req, res, next) => {
  const row = await db.prepare(`SELECT * FROM screens WHERE id = ?`).get(req.params.id)
  if (!row) return next(new HttpError(404, '大屏不存在'))
  const now = new Date().toISOString()
  await db.prepare(
    `UPDATE screens SET name = COALESCE(?, name), thumbnail = COALESCE(?, thumbnail), updated_at = ? WHERE id = ?`
  ).run(req.body?.name ?? null, req.body?.thumbnail ?? null, now, req.params.id)
  res.json({ ok: true })
}))

app.post('/api/screens/:id/duplicate', wrap(async (req, res, next) => {
  const row = await db.prepare(`SELECT * FROM screens WHERE id = ?`).get(req.params.id)
  if (!row) return next(new HttpError(404, '大屏不存在'))
  const doc = JSON.parse(row.doc)
  const id = `sc_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
  doc.id = id
  doc.name = `${row.name} 副本`
  // 重新生成节点 / 图层 id,避免与源大屏冲突
  const rid = () => `n_${Math.random().toString(36).slice(2, 9)}`
  const walk = (nodes) =>
    (nodes || []).map((n) => ({
      ...n,
      id: rid(),
      children: n.children ? walk(n.children) : undefined,
    }))
  doc.layers = (doc.layers || []).map((l) => ({ ...l, id: `l_${Math.random().toString(36).slice(2, 9)}`, nodes: walk(l.nodes) }))
  const now = new Date().toISOString()
  await db
    .prepare(
      `INSERT INTO screens (id, name, width, height, doc, version, thumbnail, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?)`
    )
    .run(id, doc.name, doc.width, doc.height, JSON.stringify(doc), 1, row.thumbnail, now, now)
  res.status(201).json({ id })
}))

app.delete('/api/screens/:id', wrap(async (req, res) => {
  await db.prepare(`DELETE FROM screens WHERE id = ?`).run(req.params.id)
  res.json({ ok: true })
}))

/* ------------------------------------------------------------------ *
 * 数据集
 * ------------------------------------------------------------------ */

const dsOut = (row) => ({
  id: row.id,
  name: row.name,
  description: row.description,
  type: row.type,
  sql: row.sql,
  sim: row.sim ? JSON.parse(row.sim) : null,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
})

app.get('/api/datasets', wrap(async (req, res) => {
  const rows = await db.prepare(`SELECT * FROM datasets ORDER BY name`).all()
  res.json({ items: rows.map(dsOut) })
}))

app.post('/api/datasets', wrap(async (req, res, next) => {
  const { name, description = '', type = 'sql', sql = '', sim = null } = req.body || {}
  if (!name) return next(new HttpError(400, '数据集名称必填'))
  const id = `ds_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
  const now = new Date().toISOString()
  await db
    .prepare(
      `INSERT INTO datasets (id, name, description, type, \`sql\`, sim, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)`
    )
    .run(id, name, description, type, type === 'sim' ? null : sql, sim ? JSON.stringify(sim) : null, now, now)
  res.status(201).json({ id })
}))

app.put('/api/datasets/:id', wrap(async (req, res, next) => {
  const row = await db.prepare(`SELECT * FROM datasets WHERE id = ?`).get(req.params.id)
  if (!row) return next(new HttpError(404, '数据集不存在'))
  const { name, description, type, sql, sim } = req.body || {}
  const now = new Date().toISOString()
  await db.prepare(
    `UPDATE datasets SET name=?, description=?, type=?, \`sql\`=?, sim=?, updated_at=? WHERE id=?`
  ).run(
    name ?? row.name,
    description ?? row.description,
    type ?? row.type,
    sql ?? row.sql,
    sim !== undefined ? (sim ? JSON.stringify(sim) : null) : row.sim,
    now,
    req.params.id
  )
  res.json({ ok: true })
}))

app.delete('/api/datasets/:id', wrap(async (req, res) => {
  await db.prepare(`DELETE FROM datasets WHERE id = ?`).run(req.params.id)
  res.json({ ok: true })
}))

app.post('/api/datasets/:id/run', wrap(async (req, res, next) => {
  const row = await db.prepare(`SELECT * FROM datasets WHERE id = ?`).get(req.params.id)
  if (!row) return next(new HttpError(404, '数据集不存在'))
  try {
    const frame = await runDataset(dsOut(row))
    res.json(frame)
  } catch (err) {
    next(new HttpError(400, `查询失败:${err.message}`))
  }
}))

app.post('/api/query', wrap(async (req, res, next) => {
  try {
    res.json(await runSql(req.body?.sql))
  } catch (err) {
    next(new HttpError(400, `查询失败:${err.message}`))
  }
}))

app.get('/api/meta/tables', wrap(async (req, res) => {
  res.json({ items: await listTables() })
}))

/* ------------------------------------------------------------------ *
 * 素材市场（代理公开模板库，服务端缓存 10 分钟）
 * ------------------------------------------------------------------ */

const MARKET_API = process.env.MARKET_API || 'https://v.le5le.com/api/data/v/list?current=1&pageSize=1000'
let marketCache = { at: 0, items: [], total: 0 }

app.get('/api/market', async (req, res, next) => {
  try {
    const refresh = req.query.refresh === '1'
    const ttl = 10 * 60 * 1000
    if (!refresh && marketCache.items.length && Date.now() - marketCache.at < ttl) {
      return res.json({ items: marketCache.items, total: marketCache.total, fetchedAt: marketCache.at, cached: true })
    }

    const resp = await fetch(MARKET_API, {
      method: 'POST',
      headers: {
        Accept: 'application/json, text/plain, */*',
        'Content-Type': 'application/json',
        Origin: 'https://v.le5le.com',
        Referer: 'https://v.le5le.com/',
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36',
      },
      body: JSON.stringify({ system: true, template: false }),
      signal: AbortSignal.timeout(25000),
    })
    if (!resp.ok) throw new HttpError(502, `素材源返回 HTTP ${resp.status}`)

    const json = await resp.json()
    const raw = Array.isArray(json?.list)
      ? json.list
      : Array.isArray(json?.data?.list)
        ? json.data.list
        : Array.isArray(json?.data)
          ? json.data
          : []

    const items = raw
      .filter((r) => r && r.image)
      .map((r) => ({
        id: String(r.id || ''),
        name: String(r.name || '未命名素材'),
        image: String(r.image || ''),
        category: String(r.case || r.folder || '未分类'),
        view: Number(r.view) || 0,
        star: Number(r.star) || 0,
        ownerName: String(r.ownerName || ''),
        updatedAt: String(r.updatedAt || ''),
      }))

    marketCache = { at: Date.now(), items, total: Number(json?.total) || items.length }
    res.json({ items, total: marketCache.total, fetchedAt: marketCache.at, cached: false })
  } catch (err) {
    next(err)
  }
})

/* ------------------------------------------------------------------ *
 * 素材市场：模板详情 + 设备图标库
 * ------------------------------------------------------------------ */

const MARKET_BASE = process.env.MARKET_BASE || 'https://v.le5le.com'

const MARKET_HEADERS = {
  Accept: 'application/json, text/plain, */*',
  'Content-Type': 'application/json',
  Origin: MARKET_BASE,
  Referer: `${MARKET_BASE}/`,
  'User-Agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36',
}

/** 模板详情缓存：id → { at, payload } */
const detailCache = new Map()
const DETAIL_TTL = 10 * 60 * 1000

/** 模板原始数据缓存（详情与一键应用共用） */
const rawCache = new Map()

const TWO_D_BASE = process.env.TWO_D_BASE || 'https://2d.le5le.com'

async function postJson(url, body, timeout = 25000) {
  const resp = await fetch(url, {
    method: 'POST',
    headers: { ...MARKET_HEADERS, Origin: new URL(url).origin, Referer: new URL(url).origin + '/' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
  })
  if (!resp.ok) throw new HttpError(502, `上游返回 HTTP ${resp.status}`)
  return resp.json()
}

/**
 * 拉场景原始数据：大屏模板走 v/get，2D 场景（2d.le5le.com）走 /api/data/2d/get。
 * 两者数据格式一样（data.pens），所以同一个转换器能直接吃。
 */
async function fetchTemplateRaw(id) {
  const hit = rawCache.get(id)
  if (hit && Date.now() - hit.at < DETAIL_TTL) return hit.raw
  let raw = null
  try {
    raw = await postJson(`${MARKET_BASE}/api/data/v/get`, { id })
    if (raw?.error || !raw?.data?.pens) raw = null
  } catch {
    raw = null
  }
  if (!raw) {
    raw = await postJson(`${TWO_D_BASE}/api/data/2d/get`, { id })
  }
  if (!raw?.data?.pens) throw new HttpError(404, '没拿到场景数据（可能需要登录或不是公开作品）')
  rawCache.set(id, { at: Date.now(), raw })
  if (rawCache.size > 40) rawCache.delete(rawCache.keys().next().value)
  return raw
}

/**
 * POST /api/market/detail  { id }
 * 拉取整屏详情，抽出用到的图片素材（设备图、背景图）。
 */
app.post('/api/market/detail', async (req, res, next) => {
  try {
    const id = String(req.body?.id || '').trim()
    if (!id) throw new HttpError(400, '缺少模板 id')
    const hit = detailCache.get(id)
    if (hit && Date.now() - hit.at < DETAIL_TTL) return res.json({ ...hit.payload, cached: true })

    // 本地模板优先：参考站关站也能看详情
    let raw = null
    try {
      raw = await getTemplateRawLocal(id)
    } catch {
      raw = null
    }
    if (!raw) raw = await fetchTemplateRaw(id)
    const data = raw?.data || {}
    const pens = Array.isArray(data.pens) ? data.pens : []

    // 提取素材：同一张图可能被多个元素复用，按 url 去重并统计用量
    const used = new Map()
    const pushImage = (url, name, kind) => {
      const u = String(url || '').trim()
      if (!u || !/^https?:/i.test(u)) return
      const item = used.get(u) || { url: u, name: name || '', kind, count: 0 }
      item.count += 1
      if (!item.name) item.name = name || ''
      used.set(u, item)
    }

    const abs = (u) => {
      const s = String(u || '').trim()
      if (!s) return ''
      if (/^https?:/i.test(s)) return s
      if (s.startsWith('//')) return `https:${s}`
      if (s.startsWith('/')) return `https://assets.le5lecdn.com${s}`
      return s
    }
    for (const p of pens) {
      if (p?.image) {
        const url = abs(p.image)
        const fileName = decodeURIComponent(String(url).split('?')[0].split('/').pop() || '')
        pushImage(url, fileName.replace(/\.(svg|png|jpe?g|webp)$/i, ''), p.name === 'square' ? '背景' : '设备')
      }
    }
    if (data.bkImage) pushImage(abs(data.bkImage), '画布背景', '背景')

    const payload = {
      id: String(raw?.id || id),
      name: String(raw?.name || ''),
      image: String(raw?.image || ''),
      width: Number(data.width) || 0,
      height: Number(data.height) || 0,
      updatedAt: String(raw?.updatedAt || ''),
      ownerName: String(raw?.ownerName || ''),
      category: String(raw?.case || ''),
      stats: {
        pens: pens.length,
        withImage: pens.filter((p) => p?.image).length,
        images: used.size,
      },
      images: [...used.values()].sort((a, b) => b.count - a.count),
      cached: false,
    }
    detailCache.set(id, { at: Date.now(), payload })
    if (detailCache.size > 60) detailCache.delete(detailCache.keys().next().value)
    res.json(payload)
  } catch (err) {
    next(err)
  }
})

/**
 * POST /api/market/apply { id, name? }
 * 把模板转换成我们的大屏文档，落库成一张新大屏，返回 id 直接打开。
 */
app.post('/api/market/apply', async (req, res, next) => {
  try {
    const id = String(req.body?.id || '').trim()
    if (!id) throw new HttpError(400, '缺少模板 id')
    const raw = await fetchTemplateRaw(id)
    const { doc, stats } = await convertTemplate(raw)
    const screenId = `sc_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
    const name = String(req.body?.name || doc.name || '导入的模板').slice(0, 40)
    doc.id = screenId
    doc.name = name
    const now = new Date().toISOString()
    await db
      .prepare(
        `INSERT INTO screens (id, name, width, height, doc, version, thumbnail, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?)`
      )
      .run(screenId, name, doc.width, doc.height, JSON.stringify(doc), 1, null, now, now)
    res.status(201).json({ id: screenId, name, stats })
  } catch (err) {
    next(err)
  }
})

/** 图标库缓存（上游一次 ~35MB，本地裁剪成需要的字段） */
let iconCache = { at: 0, items: [], categories: [] }
const ICON_TTL = 30 * 60 * 1000

const ICON_LABELS = {
  electrical: '电气 / 电工电子',
  fluid_power: '流体动力',
  aws3: '云服务（AWS）',
  aws4: '云服务（AWS 2）',
  cisco: '网络设备（CISCO）',
  networks: '网络拓扑',
  gmdl: '通用模型',
  floorplan: '平面 / 家具',
  arrows: '箭头',
  basic: '基础图形',
  azure: '微软云',
  atlassian: 'Atlassian',
  bpmn: '流程 BPMN',
  weblogos: '品牌 LOGO',
}

async function loadIcons() {
  const resp = await fetch(`${MARKET_BASE}/api/tools?pageCount=2000`, {
    headers: { Accept: 'application/json, text/plain, */*', Referer: `${MARKET_BASE}/` },
    signal: AbortSignal.timeout(60000),
  })
  if (!resp.ok) throw new HttpError(502, `图标库返回 HTTP ${resp.status}`)
  const raw = await resp.json()
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.list) ? raw.list : []
  const items = list
    .filter((t) => t && (t.svg || t.image))
    .map((t) => {
      const fullname = String(t.fullname || '')
      const category = fullname.split('.')[0] || 'other'
      return {
        id: String(t.id || ''),
        name: String(t.name || ''),
        fullname,
        category,
        svg: String(t.svg || ''),
        image: String(t.image || ''),
      }
    })
  const counts = new Map()
  for (const it of items) counts.set(it.category, (counts.get(it.category) || 0) + 1)
  const categories = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([key, count]) => ({ key, label: ICON_LABELS[key] || key, count }))
  iconCache = { at: Date.now(), items, categories }
}

/**
 * GET /api/market/icons?category=&keyword=&page=1&pageSize=48
 * 设备 / 元件图标库：默认只回前 48 条，带分类和总数。
 */
app.get('/api/market/icons', async (req, res, next) => {
  try {
    const refresh = req.query.refresh === '1'
    if (refresh || !iconCache.items.length || Date.now() - iconCache.at > ICON_TTL) await loadIcons()

    const category = String(req.query.category || '').trim()
    const keyword = String(req.query.keyword || '').trim().toLowerCase()
    const page = Math.max(1, Number(req.query.page) || 1)
    const pageSize = Math.max(1, Math.min(120, Number(req.query.pageSize) || 48))

    const filtered = iconCache.items.filter((it) => {
      if (category && category !== 'all' && it.category !== category) return false
      if (!keyword) return true
      return it.name.toLowerCase().includes(keyword) || it.fullname.toLowerCase().includes(keyword)
    })
    const start = (page - 1) * pageSize
    res.json({
      items: filtered.slice(start, start + pageSize),
      total: filtered.length,
      page,
      pageSize,
      categories: iconCache.categories,
      fetchedAt: iconCache.at,
    })
  } catch (err) {
    next(err)
  }
})

/* ------------------------------------------------------------------ *
 * 2D 资源库（2d.le5le.com 场景 / 图标，全部落到本地）
 * ------------------------------------------------------------------ */

/** 本地大屏模板（113 个，已落地；不依赖参考站是否在线） */
app.get('/api/templates', wrap(async (req, res) => {
  res.json(await listTemplates(Number(req.query.limit) || 200, String(req.query.q || '')))
}))

app.post('/api/templates/:id/apply', async (req, res, next) => {
  try {
    const raw = await getTemplateRawLocal(req.params.id)
    if (!raw) throw new HttpError(404, '本地没有这个大屏模板，先同步资源库')
    const { doc, stats } = await convertTemplate(raw)
    const screenId = `sc_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
    const name = String(req.body?.name || raw.name || '导入的模板').slice(0, 40)
    doc.id = screenId
    doc.name = name
    const now = new Date().toISOString()
    await db
      .prepare(
        `INSERT INTO screens (id, name, width, height, doc, version, thumbnail, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?)`
      )
      .run(screenId, name, doc.width, doc.height, JSON.stringify(doc), 1, null, now, now)
    res.status(201).json({ id: screenId, name, stats })
  } catch (err) {
    next(err)
  }
})

app.get('/api/scenes2d', wrap(async (req, res) => {
  res.json(await listScenes2d(Number(req.query.limit) || 200, String(req.query.q || '')))
}))

app.post('/api/scenes2d/add', async (req, res, next) => {
  try {
    const out = await addScene2d(req.body?.input ?? req.body?.url ?? req.body?.id)
    res.status(201).json(out)
  } catch (err) {
    next(err)
  }
})

app.get('/api/scenes2d/:id/doc', wrap(async (req, res, next) => {
  const data = await getScene2dDoc(req.params.id)
  if (!data) return next(new HttpError(404, '本地没有这个 2D 场景'))
  res.json(data)
}))

app.post('/api/scenes2d/:id/apply', async (req, res, next) => {
  try {
    const raw = await getScene2dRaw(req.params.id)
    if (!raw) throw new HttpError(404, '本地没有这个 2D 场景，先同步资源库')
    const { doc, stats } = await convertTemplate(raw)
    const screenId = `sc_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
    const name = String(req.body?.name || raw.name || '2D 场景').slice(0, 40)
    doc.id = screenId
    doc.name = name
    const now = new Date().toISOString()
    await db
      .prepare(
        `INSERT INTO screens (id, name, width, height, doc, version, thumbnail, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?)`
      )
      .run(screenId, name, doc.width, doc.height, JSON.stringify(doc), 1, null, now, now)
    res.status(201).json({ id: screenId, name, stats })
  } catch (err) {
    next(err)
  }
})

app.post('/api/market/import-2d', (req, res, next) => {
  try {
    const scope = String(req.body?.scope || 'all')
    if (!['icons', 'scenes', 'templates', 'images', 'all'].includes(scope)) throw new HttpError(400, 'scope 只能是 icons / scenes / templates / images / all')
    const r = import2d(scope)
    if (!r.started) return res.status(409).json({ error: '已有同步任务在进行中', status: import2dStatus() })
    res.status(202).json({ started: true, status: import2dStatus() })
  } catch (err) {
    next(err)
  }
})

app.get('/api/market/import-2d-status', (req, res) => {
  res.json(import2dStatus())
})

/* ------------------------------------------------------------------ *
 * 素材市场：全量下载到本地（图标 + 模板缩略图 + 模板里的设备图）
 * ------------------------------------------------------------------ */

app.post('/api/market/import-all', (req, res, next) => {
  try {
    const scope = String(req.body?.scope || 'all')
    if (!['icons', 'templates', 'all'].includes(scope)) throw new HttpError(400, 'scope 只能是 icons / templates / all')
    const r = importAll(scope)
    if (!r.started) return res.status(409).json({ error: '已有下载任务在进行中', status: importStatus() })
    res.status(202).json({ started: true, status: importStatus() })
  } catch (err) {
    next(err)
  }
})

app.get('/api/market/import-status', (req, res) => {
  res.json(importStatus())
})

/* ------------------------------------------------------------------ *
 * 图片资源
 * ------------------------------------------------------------------ */

app.get('/api/assets', wrap(async (req, res) => {
  const limit = Math.max(1, Math.min(3000, Number(req.query.limit) || 120))
  const rows = await db
    .prepare(`SELECT id, name, mime, source, size, created_at FROM assets ORDER BY created_at DESC LIMIT ?`)
    .all(limit)
  const totalRow = await db.prepare(`SELECT COUNT(*) AS c FROM assets`).get()
  const stats = await assetStats()
  res.json({
    items: rows.map((r) => ({
      id: r.id,
      name: r.name,
      mime: r.mime,
      source: r.source || '',
      size: Number(r.size) || 0,
      createdAt: r.created_at,
      url: `/api/assets/${r.id}`,
    })),
    total: Number(totalRow?.c ?? 0),
    bytes: stats.bytes,
    dir: ASSETS_DIR,
  })
}))

/** 从网址导入图片：服务端下载后存成本地资源，避免跨域/外链失效 */
app.post('/api/assets/import', async (req, res, next) => {
  try {
    const raw = String(req.body?.url ?? '').trim()
    if (!raw) throw new HttpError(400, '缺少图片地址')
    let target
    try {
      target = new URL(raw)
    } catch {
      throw new HttpError(400, '图片地址格式不对')
    }
    if (!/^https?:$/.test(target.protocol)) throw new HttpError(400, '只支持 http / https 图片')

    const resp = await fetch(target, { signal: AbortSignal.timeout(15000), redirect: 'follow' })
    if (!resp.ok) throw new HttpError(400, `图片下载失败：HTTP ${resp.status}`)
    const mime = (resp.headers.get('content-type') || 'image/png').split(';')[0].trim()
    if (!/^image\//.test(mime)) throw new HttpError(400, `这个地址不是图片（${mime}）`)
    const buf = Buffer.from(await resp.arrayBuffer())
    if (!buf.length) throw new HttpError(400, '图片是空的')
    if (buf.length > 12 * 1024 * 1024) throw new HttpError(400, '图片超过 12MB')

    let name = 'image'
    try {
      name = decodeURIComponent(target.pathname.split('/').filter(Boolean).pop() || 'image').slice(0, 80)
    } catch {
      /* 名字解析失败就用默认名 */
    }
    const source = String(req.body?.source || raw)
    const existed = await db.prepare(`SELECT id FROM assets WHERE source = ? LIMIT 1`).get(source)
    if (existed?.id) {
      return res.json({ id: existed.id, url: `/api/assets/${existed.id}`, name, size: 0, reused: true })
    }
    const id = `as_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
    const file = writeAssetFile(id, mime, buf, name)
    await db
      .prepare(`INSERT INTO assets (id, name, mime, data, source, path, size, created_at) VALUES (?,?,?,?,?,?,?,?)`)
      .run(id, name, mime, '', source, file, buf.length, new Date().toISOString())
    res.status(201).json({ id, url: `/api/assets/${id}`, name, size: buf.length })
  } catch (err) {
    next(err)
  }
})

app.delete('/api/assets/:id', wrap(async (req, res) => {
  const row = await db.prepare(`SELECT * FROM assets WHERE id = ?`).get(req.params.id)
  if (!row) return res.json({ ok: false })
  deleteAssetFile(row)
  await db.prepare(`DELETE FROM assets WHERE id = ?`).run(req.params.id)
  res.json({ ok: true })
}))

app.post('/api/assets', wrap(async (req, res, next) => {
  const { name = 'image', mime = 'image/png', data, source = '' } = req.body || {}
  if (!data) return next(new HttpError(400, '缺少图片数据'))
  try {
    const base64 = String(data).replace(/^data:[^;]+;base64,/, '')
    const buf = Buffer.from(base64, 'base64')
    if (!buf.length) throw new HttpError(400, '图片是空的')
    if (buf.length > 20 * 1024 * 1024) throw new HttpError(400, '图片超过 20MB')
    const id = `as_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
    const file = writeAssetFile(id, mime, buf, name)
    await db
      .prepare(`INSERT INTO assets (id, name, mime, data, source, path, size, created_at) VALUES (?,?,?,?,?,?,?,?)`)
      .run(id, name, mime, '', String(source || ''), file, buf.length, new Date().toISOString())
    res.status(201).json({ id, url: `/api/assets/${id}`, size: buf.length })
  } catch (err) {
    next(err)
  }
}))

app.get('/api/assets/stats', wrap(async (req, res) => {
  res.json(await assetStats())
}))

app.get('/api/assets/:id', wrap(async (req, res, next) => {
  const row = await db.prepare(`SELECT * FROM assets WHERE id = ?`).get(req.params.id)
  if (!row) return next(new HttpError(404, '资源不存在'))
  const buf = readAssetBuffer(row)
  if (!buf) return next(new HttpError(404, '素材文件丢失'))
  res.setHeader('Content-Type', row.mime)
  res.setHeader('Cache-Control', 'public, max-age=31536000')
  res.send(buf)
}))

/** 素材库存储概况（文件目录 + 总量） */
/* ------------------------------------------------------------------ *
 * 生产环境静态托管
 * ------------------------------------------------------------------ */

import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { existsSync } from 'node:fs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DIST = path.resolve(__dirname, '../dist')
if (existsSync(DIST)) {
  app.use(express.static(DIST))
  app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(DIST, 'index.html')))
}

app.use((err, req, res, next) => {
  const status = err.status || 500
  if (status >= 500) console.error('[api]', err)
  res.status(status).json({ error: err.message || '服务器错误' })
})

app.listen(PORT, '127.0.0.1', async () => {
  const tables = await listUserTables()
  console.log(`\n  ⚡ DataV API  http://127.0.0.1:${PORT}`)
  console.log(`     MySQL     ${MYSQL_CONFIG.host}:${MYSQL_CONFIG.port}/${DB_NAME}`)
  console.log(`     数据表     ${tables.map((t) => t.name).join(', ') || '(空)'}\n`)
})
