import { db } from './db.js'
import { writeAssetFile } from './assets.js'

/**
 * le5le 2D（2d.le5le.com）资源落地：
 *  - 场景库：/api/data/2d/list（shared / system 两类，公开可匿名拉）→ 存 raw JSON + 本地缩略图
 *  - 图标库：assets.le5lecdn.com/2d/icon/<set>/iconfont.js 里的 <symbol> 逐个转成 SVG
 *
 * 全部写进本地 MySQL / data/assets，不依赖外链；转换屏幕时才按需把图片落盘。
 */

const TWO_D_BASE = process.env.TWO_D_BASE || 'https://2d.le5le.com'
const CDN_BASE = process.env.LE5LE_CDN || 'https://assets.le5lecdn.com'
function jsonListSafe(v) {
  if (Array.isArray(v)) return v
  if (!v) return []
  try {
    const parsed = JSON.parse(String(v).replace(/'/g, '"'))
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

const PAGE = 10 // 上游列表接口固定每页 10 条,传更大也只回 10 条

const ICON_SETS = [
  { key: 'common', dir: '通用图标' },
  { key: 'topology2d', dir: '2d' },
  { key: 'sgcc', dir: '国家电网' },
  { key: 'electrical', dir: '电气工程' },
]

const HEADERS = {
  Accept: 'application/json, text/plain, */*',
  'Content-Type': 'application/json',
  Origin: TWO_D_BASE,
  Referer: `${TWO_D_BASE}/`,
}

const state = {
  running: false,
  scope: null,
  phase: '',
  done: 0,
  total: 0,
  added: 0,
  skipped: 0,
  errors: 0,
  bytes: 0,
  startedAt: 0,
  finishedAt: 0,
  lastError: '',
}

export function import2dStatus() {
  return { ...state }
}

const uid = () => `as_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

async function postJson(url, body, timeout = 40000) {
  const resp = await fetch(url, { method: 'POST', headers: HEADERS, body: JSON.stringify(body), signal: AbortSignal.timeout(timeout) })
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
  return resp.json()
}

/** 场景缩略图有时是 /image/topology/xxx.png 这种站内相对路径 */
function absPreview(u) {
  const s = String(u || '').trim()
  if (!s) return ''
  if (/^https?:/i.test(s)) return s
  if (s.startsWith('//')) return `https:${s}`
  if (s.startsWith('/')) return `${TWO_D_BASE}${s}`
  return s
}

async function fetchBuffer(url, timeout = 30000) {
  const resp = await fetch(url, { signal: AbortSignal.timeout(timeout) })
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
  return Buffer.from(await resp.arrayBuffer())
}

async function fetchImage(url, timeout = 30000) {
  const resp = await fetch(url, { signal: AbortSignal.timeout(timeout) })
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
  const mime = (resp.headers.get('content-type') || 'image/png').split(';')[0].trim()
  if (!/^image\//.test(mime)) throw new Error(`不是图片(${mime})`)
  return { mime, buf: Buffer.from(await resp.arrayBuffer()) }
}

function nameOf(url) {
  try {
    return decodeURIComponent(String(url).split('?')[0].split('/').filter(Boolean).pop() || 'image').slice(0, 80)
  } catch {
    return 'image'
  }
}

async function mapLimit(list, limit, fn) {
  let i = 0
  await Promise.all(
    Array.from({ length: Math.min(limit, list.length) }, async () => {
      while (i < list.length) {
        const k = i++
        await fn(list[k], k)
      }
    })
  )
}

/** 把 90 个场景里引用到的设备图/背景图全部下载到本地（去重后约 500 张） */
async function importSceneImages() {
  state.phase = '统计场景内素材'
  const rows = await db.prepare(`SELECT raw FROM scenes2d`).all()
  const urls = new Set()
  const collect = (u) => {
    const s = String(u || '').trim()
    if (!s) return
    const abs = /^https?:/i.test(s) ? s : s.startsWith('//') ? `https:${s}` : s.startsWith('/') ? `${CDN_BASE}${s}` : s
    if (/^https?:/i.test(abs)) urls.add(abs)
  }
  for (const r of rows) {
    let raw
    try {
      raw = JSON.parse(r.raw)
    } catch {
      continue
    }
    for (const p of raw?.data?.pens || []) collect(p.image)
    collect(raw?.data?.bkImage)
  }
  state.phase = '下载场景内素材'
  state.total += urls.size
  const list = [...urls]
  await mapLimit(list, 5, async (u) => {
    try {
      const existed = await db.prepare(`SELECT id FROM assets WHERE source = ? LIMIT 1`).get(u)
      if (existed?.id) {
        state.skipped += 1
      } else {
        const { mime, buf } = await fetchImage(u)
        await saveAsset(nameOf(u), mime, buf, u)
        state.added += 1
      }
    } catch (err) {
      state.errors += 1
      state.lastError = `${nameOf(u)}: ${err.message}`
    }
    state.done += 1
  })
}

async function saveAsset(name, mime, buf, source) {
  const existed = await db.prepare(`SELECT id FROM assets WHERE source = ? LIMIT 1`).get(source)
  if (existed?.id) return existed.id
  const id = uid()
  const file = writeAssetFile(id, mime, buf, name)
  await db
    .prepare(`INSERT INTO assets (id, name, mime, data, source, path, size, created_at) VALUES (?,?,?,?,?,?,?,?)`)
    .run(id, name, mime, '', source, file, buf.length, new Date().toISOString())
  state.bytes += buf.length
  return id
}

/* ------------------------------------------------------------------ *
 * 2D 图标库：iconfont.js 里的 <symbol> → 独立 SVG
 * ------------------------------------------------------------------ */

function parseSymbols(js) {
  const out = []
  const re = /<symbol\s+id="([^"]+)"\s+viewBox="([^"]*)"[^>]*>([\s\S]*?)<\/symbol>/g
  let m
  while ((m = re.exec(js))) out.push({ id: m[1], viewBox: m[2] || '0 0 1024 1024', body: m[3] })
  return out
}

function toSvg(symbol) {
  // 2D 图标是单色描边风格，深色背景下换成浅色
  const body = symbol.body
    .replace(/fill="#[0-9a-f]{3,6}"/gi, 'fill="#dce9f7"')
    .replace(/fill="currentColor"/gi, 'fill="#dce9f7"')
    .replace(/<g\s+fill=""/gi, '<g fill="#dce9f7"')
  const wrapped = body.includes('fill=') ? body : `<g fill="#dce9f7">${body}</g>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${symbol.viewBox}" width="48" height="48">${wrapped}</svg>`
}

async function importIconSet(set) {
  const dir = encodeURIComponent(set.dir)
  const [metaRaw, jsRaw] = await Promise.all([
    fetch(`${CDN_BASE}/2d/icon/${dir}/iconfont.json`, { signal: AbortSignal.timeout(30000) }).then((r) => r.json()),
    fetch(`${CDN_BASE}/2d/icon/${dir}/iconfont.js`, { signal: AbortSignal.timeout(60000) }).then((r) => r.text()),
  ])
  const glyphs = new Map((metaRaw.glyphs || []).map((g) => [`ticon-${g.font_class}`, g]))
  const symbols = parseSymbols(jsRaw)
  const setName = metaRaw.name || set.dir
  state.total += symbols.length
  for (const sym of symbols) {
    const glyph = glyphs.get(sym.id)
    const label = glyph?.name || sym.id.replace(/^ticon-/, '')
    const fileClass = glyph?.font_class || sym.id.replace(/^ticon-/, '')
    try {
      const svg = toSvg(sym)
      await saveAsset(`${setName}-${label}.svg`.replace(/[\\/:*?"<>|]/g, '_'), 'image/svg+xml', Buffer.from(svg, 'utf8'), `le5le:2d-icon:${set.key}:${fileClass}`)
      state.added += 1
    } catch (err) {
      state.errors += 1
      state.lastError = `${label}: ${err.message}`
    }
    state.done += 1
  }
}

async function importIcons() {
  state.phase = '导入 2D 图标库'
  for (const set of ICON_SETS) {
    state.phase = `导入 2D 图标库（${set.dir}）`
    try {
      await importIconSet(set)
    } catch (err) {
      state.errors += 1
      state.lastError = `图标集 ${set.dir}: ${err.message}`
    }
  }
}

/* ------------------------------------------------------------------ *
 * 2D 场景库
 * ------------------------------------------------------------------ */

function num(v, d = 0) {
  const n = parseFloat(String(v))
  return Number.isFinite(n) ? n : d
}

async function importScenes() {
  state.phase = '拉取 2D 场景列表'
  const ids = new Map()
  for (const filter of [{ shared: true }, { system: true }]) {
    let current = 1
    for (;;) {
      // 注意：current/pageSize 必须放在 query 上，放 body 里上游只会回第一页
      const res = await postJson(`${TWO_D_BASE}/api/data/2d/list?current=${current}&pageSize=${PAGE}`, {
        ...filter,
        current,
        pageSize: PAGE,
      })
      const list = res.list || []
      for (const it of list) if (it?.id) ids.set(it.id, it)
      const total = Number(res.total || 0)
      if (!list.length || current * PAGE >= total) break
      current += 1
    }
  }
  state.total = ids.size
  state.phase = '下载 2D 场景'
  for (const [id, meta] of ids) {
    try {
      const raw = await postJson(`${TWO_D_BASE}/api/data/2d/get`, { id })
      const data = raw?.data || {}
      const pens = Array.isArray(data.pens) ? data.pens : []
      const width = Math.max(320, Math.round(num(data.width, 1920)))
      const height = Math.max(240, Math.round(num(data.height, 1080)))
      let preview = ''
      const previewUrl = absPreview(meta.image)
      if (previewUrl) {
        try {
          const buf = await fetchBuffer(previewUrl)
          const assetId = await saveAsset(`${meta.name || id}.png`, 'image/png', buf, previewUrl)
          preview = `/api/assets/${assetId}`
        } catch {
          preview = previewUrl
        }
      }
      const now = new Date().toISOString()
      await db
        .prepare(
          `INSERT INTO scenes2d (id, name, category, preview, views, stars, price, owner, width, height, nodes, raw, updated_at, created_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
           ON DUPLICATE KEY UPDATE name = VALUES(name), category = VALUES(category), preview = VALUES(preview),
             views = VALUES(views), stars = VALUES(stars), price = VALUES(price), owner = VALUES(owner),
             width = VALUES(width), height = VALUES(height), nodes = VALUES(nodes), raw = VALUES(raw),
             updated_at = VALUES(updated_at)`
        )
        .run(
          id,
          String(raw.name || meta.name || id).slice(0, 120),
          String(raw.class || meta.class || '').slice(0, 60),
          preview,
          Number(meta.view || 0),
          Number(meta.star || 0),
          String(meta.price ?? ''),
          String(raw.ownerName || raw.editorName || '').slice(0, 60),
          width,
          height,
          pens.length,
          JSON.stringify(raw),
          String(raw.updatedAt || meta.updatedAt || ''),
          now
        )
      state.added += 1
    } catch (err) {
      state.errors += 1
      state.lastError = `${meta.name || id}: ${err.message}`
    }
    state.done += 1
  }
}

/* ------------------------------------------------------------------ *
 * 大屏模板（v.le5le.com 的 113 个模板，同样落地到本地）
 * ------------------------------------------------------------------ */

const MARKET_BASE = process.env.MARKET_BASE || 'https://v.le5le.com'
const MARKET_HEADERS = {
  ...HEADERS,
  Origin: MARKET_BASE,
  Referer: `${MARKET_BASE}/`,
}

async function fetchMarketList() {
  const resp = await fetch(`${MARKET_BASE}/api/data/v/list?current=1&pageSize=1000`, {
    method: 'POST',
    headers: MARKET_HEADERS,
    body: JSON.stringify({ system: true, template: false }),
    signal: AbortSignal.timeout(60000),
  })
  if (!resp.ok) throw new Error(`模板列表 HTTP ${resp.status}`)
  const json = await resp.json()
  return json?.list || json?.data?.list || []
}

async function fetchTemplateRaw(id) {
  const resp = await fetch(`${MARKET_BASE}/api/data/v/get`, {
    method: 'POST',
    headers: MARKET_HEADERS,
    body: JSON.stringify({ id }),
    signal: AbortSignal.timeout(40000),
  })
  if (!resp.ok) throw new Error(`模板详情 HTTP ${resp.status}`)
  const raw = await resp.json()
  if (raw?.error || !raw?.data) throw new Error(raw?.error || '模板没有数据')
  return raw
}

async function importTemplates() {
  state.phase = '拉取大屏模板列表'
  const list = await fetchMarketList()
  state.total += list.length
  state.phase = '下载大屏模板'
  for (const meta of list) {
    try {
      const raw = await fetchTemplateRaw(meta.id)
      const data = raw.data || {}
      const pens = Array.isArray(data.pens) ? data.pens : []
      let preview = ''
      const previewUrl = String(meta.image || '')
      if (previewUrl) {
        try {
          const { mime, buf } = await fetchImage(previewUrl)
          const assetId = await saveAsset(`${meta.name || meta.id}.png`, mime, buf, previewUrl)
          preview = `/api/assets/${assetId}`
        } catch {
          preview = previewUrl
        }
      }
      await db
        .prepare(
          `INSERT INTO templates (id, name, category, preview, views, stars, owner, width, height, nodes, raw, updated_at, created_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
           ON DUPLICATE KEY UPDATE name = VALUES(name), category = VALUES(category), preview = VALUES(preview),
             views = VALUES(views), stars = VALUES(stars), owner = VALUES(owner), width = VALUES(width),
             height = VALUES(height), nodes = VALUES(nodes), raw = VALUES(raw), updated_at = VALUES(updated_at)`
        )
        .run(
          meta.id,
          String(raw.name || meta.name || meta.id).slice(0, 120),
          String(meta.case || meta.folder || '未分类').slice(0, 60),
          preview,
          Number(meta.view || 0),
          Number(meta.star || 0),
          String(meta.ownerName || '').slice(0, 60),
          Math.round(num(data.width, 1920)),
          Math.round(num(data.height, 1080)),
          pens.length,
          JSON.stringify(raw),
          String(meta.updatedAt || ''),
          new Date().toISOString()
        )
      state.added += 1
    } catch (err) {
      state.errors += 1
      state.lastError = `${meta.name || meta.id}: ${err.message}`
    }
    state.done += 1
  }
}

/** 本地大屏模板列表 */
export async function listTemplates(limit = 200, keyword = '') {
  const kw = String(keyword || '').trim()
  const like = `%${kw}%`
  const rows = await db
    .prepare(
      `SELECT id, name, category, preview, views, stars, owner, width, height, nodes, updated_at FROM templates
       WHERE (? = '' OR name LIKE ? OR owner LIKE ?)
       ORDER BY views DESC LIMIT ?`
    )
    .all(kw, like, like, Math.max(1, Math.min(500, Number(limit) || 200)))
  return {
    items: rows.map((r) => ({
      id: r.id,
      name: r.name,
      category: r.category,
      image: r.preview,
      views: Number(r.views) || 0,
      stars: Number(r.stars) || 0,
      owner: r.owner,
      width: Number(r.width) || 1920,
      height: Number(r.height) || 1080,
      nodes: Number(r.nodes) || 0,
      updatedAt: r.updated_at,
    })),
    total: rows.length,
  }
}

export async function getTemplateRawLocal(id) {
  const row = await db.prepare(`SELECT raw FROM templates WHERE id = ?`).get(id)
  return row ? JSON.parse(row.raw) : null
}

/* ------------------------------------------------------------------ *
 * 对外：启动一次同步
 * ------------------------------------------------------------------ */

export function import2d(scope = 'all') {
  if (state.running) return { started: false }
  Object.assign(state, {
    running: true,
    scope,
    phase: '准备中',
    done: 0,
    total: 0,
    added: 0,
    skipped: 0,
    errors: 0,
    bytes: 0,
    startedAt: Date.now(),
    finishedAt: 0,
    lastError: '',
  })
  ;(async () => {
    try {
      if (scope === 'icons' || scope === 'all') await importIcons()
      if (scope === 'scenes' || scope === 'all') await importScenes()
      if (scope === 'templates' || scope === 'all') await importTemplates()
      if (scope === 'images' || scope === 'all') {
        await importSceneImages()
        await importTemplateImages()
      }
      state.phase = '完成'
    } catch (err) {
      state.errors += 1
      state.lastError = err.message
      state.phase = '出错'
    } finally {
      state.running = false
      state.finishedAt = Date.now()
    }
  })()
  return { started: true }
}

/** 大屏模板里引用到的图片也下载到本地 */
async function importTemplateImages() {
  state.phase = '统计大屏模板素材'
  const rows = await db.prepare(`SELECT raw FROM templates`).all()
  const urls = new Set()
  const collect = (u) => {
    const s = String(u || '').trim()
    if (!s) return
    const abs = /^https?:/i.test(s) ? s : s.startsWith('//') ? `https:${s}` : s.startsWith('/') ? `${CDN_BASE}${s}` : s
    if (/^https?:/i.test(abs)) urls.add(abs)
  }
  for (const r of rows) {
    let raw
    try {
      raw = JSON.parse(r.raw)
    } catch {
      continue
    }
    for (const p of raw?.data?.pens || []) {
      collect(p.image)
      for (const u of jsonListSafe(p.lineAnimateImages)) collect(u)
    }
    collect(raw?.data?.bkImage)
  }
  state.phase = '下载大屏模板素材'
  state.total += urls.size
  await mapLimit([...urls], 5, async (u) => {
    try {
      const existed = await db.prepare(`SELECT id FROM assets WHERE source = ? LIMIT 1`).get(u)
      if (existed?.id) state.skipped += 1
      else {
        const { mime, buf } = await fetchImage(u)
        await saveAsset(nameOf(u), mime, buf, u)
        state.added += 1
      }
    } catch (err) {
      state.errors += 1
      state.lastError = `${nameOf(u)}: ${err.message}`
    }
    state.done += 1
  })
}

/** 从链接 / ID 拉一个 2D 场景进本地库 */
export async function addScene2d(input) {
  const raw0 = String(input || '').trim()
  const m = /[?&]id=([A-Za-z0-9_-]+)/.exec(raw0) || /^([A-Za-z0-9_-]{8,})$/.exec(raw0)
  const id = m ? m[1] : ''
  if (!id) throw new Error('没认出场景 ID，请粘贴 2d.le5le.com 的作品地址或 36 位 ID')
  const raw = await postJson(`${TWO_D_BASE}/api/data/2d/get`, { id })
  if (!raw?.data) throw new Error('这个场景没有公开数据（可能未公开或需要登录）')
  const data = raw.data
  const pens = Array.isArray(data.pens) ? data.pens : []
  const width = Math.max(320, Math.round(num(data.width, 1920)))
  const height = Math.max(240, Math.round(num(data.height, 1080)))
  let preview = ''
  const previewUrl = raw.image ? absPreview(raw.image) : ''
  if (previewUrl) {
    try {
      const { mime, buf } = await fetchImage(previewUrl)
      const assetId = await saveAsset(`${raw.name || id}.png`, mime, buf, previewUrl)
      preview = `/api/assets/${assetId}`
    } catch {
      preview = previewUrl
    }
  }
  const now = new Date().toISOString()
  await db
    .prepare(
      `INSERT INTO scenes2d (id, name, category, preview, views, stars, price, owner, width, height, nodes, raw, doc, updated_at, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,NULL,?,?)
       ON DUPLICATE KEY UPDATE name = VALUES(name), category = VALUES(category), preview = VALUES(preview),
         width = VALUES(width), height = VALUES(height), nodes = VALUES(nodes), raw = VALUES(raw),
         doc = NULL, updated_at = VALUES(updated_at)`
    )
    .run(
      id,
      String(raw.name || id).slice(0, 120),
      String(raw.class || '').slice(0, 60),
      preview,
      Number(raw.view || 0),
      Number(raw.star || 0),
      String(raw.price ?? ''),
      String(raw.ownerName || raw.editorName || '').slice(0, 60),
      width,
      height,
      pens.length,
      JSON.stringify(raw),
      String(raw.updatedAt || ''),
      now
    )
  return { id, name: String(raw.name || id), nodes: pens.length }
}

/** 本地 2D 场景列表 */
export async function listScenes2d(limit = 200, keyword = '') {
  const like = `%${String(keyword || '').trim()}%`
  const rows = await db
    .prepare(
      `SELECT id, name, category, preview, views, stars, price, owner, width, height, nodes, updated_at FROM scenes2d
       WHERE (? = '' OR name LIKE ? OR category LIKE ?)
       ORDER BY views DESC LIMIT ?`
    )
    .all(String(keyword || '').trim(), like, like, Math.max(1, Math.min(500, Number(limit) || 200)))
  return {
    items: rows.map((r) => ({
      id: r.id,
      name: r.name,
      category: r.category,
      preview: r.preview,
      views: Number(r.views) || 0,
      stars: Number(r.stars) || 0,
      price: r.price,
      owner: r.owner,
      width: Number(r.width) || 1920,
      height: Number(r.height) || 1080,
      nodes: Number(r.nodes) || 0,
      updatedAt: r.updated_at,
    })),
    total: rows.length,
  }
}

/** 取转换后的场景文档（首次会转换并写回 doc 列） */
export async function getScene2dDoc(id) {
  const row = await db.prepare(`SELECT id, name, width, height, doc FROM scenes2d WHERE id = ?`).get(id)
  if (!row) return null
  if (row.doc) {
    try {
      return { id: row.id, name: row.name, width: row.width, height: row.height, doc: JSON.parse(row.doc) }
    } catch {
      /* 缓存坏了就重新转 */
    }
  }
  const raw = await getScene2dRaw(id)
  if (!raw) return null
  const { convertTemplate } = await import('./convert.js')
  const { doc } = await convertTemplate(raw)
  await db.prepare(`UPDATE scenes2d SET doc = ? WHERE id = ?`).run(JSON.stringify(doc), id)
  return { id: row.id, name: row.name, width: doc.width, height: doc.height, doc }
}

export async function getScene2dRaw(id) {
  const row = await db.prepare(`SELECT raw FROM scenes2d WHERE id = ?`).get(id)
  return row ? JSON.parse(row.raw) : null
}
