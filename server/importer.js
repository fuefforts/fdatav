import { db } from './db.js'
import { writeAssetFile } from './assets.js'

/**
 * 一次性把素材市场里的资源全量搬到本地：
 *  - 设备图标库（/api/tools，1460 个 SVG）
 *  - 大屏模板缩略图（/api/data/v/list）
 *  - 每个模板里用到的设备图 / 底图（/api/data/v/get → data.pens[].image）
 *
 * 图片落 data/assets/ 文件，数据库只存元数据；按 source 去重，可重复执行（增量）。
 * 任务在服务端后台跑，前端轮询 /api/market/import-status 看进度。
 */

const MARKET_BASE = process.env.MARKET_BASE || 'https://v.le5le.com'
const HEADERS = {
  Accept: 'application/json, text/plain, */*',
  'Content-Type': 'application/json',
  Origin: MARKET_BASE,
  Referer: `${MARKET_BASE}/`,
  'User-Agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36',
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

export function importStatus() {
  return { ...state }
}

const uid = () => `as_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

async function hasSource(source) {
  return !!(await db.prepare(`SELECT id FROM assets WHERE source = ? LIMIT 1`).get(source))
}

async function insertAsset(name, mime, buf, source) {
  const id = uid()
  const file = writeAssetFile(id, mime, buf, name)
  await db.prepare(
    `INSERT INTO assets (id, name, mime, data, source, path, size, created_at) VALUES (?,?,?,?,?,?,?,?)`
  ).run(id, name, mime, '', source, file, buf.length, new Date().toISOString())
  state.bytes += buf.length
}

async function fetchBytes(url, timeout = 20000) {
  const resp = await fetch(url, { signal: AbortSignal.timeout(timeout), redirect: 'follow' })
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
  const mime = (resp.headers.get('content-type') || '').split(';')[0].trim()
  const buf = Buffer.from(await resp.arrayBuffer())
  return { mime, buf }
}

function nameOf(url, fallback = 'image') {
  try {
    return decodeURIComponent(String(url).split('?')[0].split('/').filter(Boolean).pop() || fallback).slice(0, 80)
  } catch {
    return fallback
  }
}

/** 图标是黑色描边，深色底上要换浅色（与前端 iconDataUrl 保持一致） */
function recolorSvg(svg) {
  return String(svg || '')
    .replace(/#(?:0{3}|0{6}|1{3}|1{6}|2{3}|2{6}|3{3}|3{6})(?=\b|["'\s;)])/gi, '#dce9f7')
    .replace(/(fill|stroke)=["']black["']/gi, '$1="#dce9f7"')
}

async function importImageUrl(url) {
  const source = String(url || '')
  if (!source || !/^https?:/i.test(source)) return
  if (await hasSource(source)) {
    state.skipped += 1
    return
  }
  try {
    const { mime, buf } = await fetchBytes(url)
    if (!/^image\//.test(mime)) throw new Error(`不是图片（${mime}）`)
    if (buf.length > 12 * 1024 * 1024) throw new Error('超过 12MB')
    await insertAsset(nameOf(url), mime, buf, source)
    state.added += 1
  } catch (err) {
    state.errors += 1
    state.lastError = `${nameOf(url)}: ${err.message}`
  } finally {
    state.done += 1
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

async function importIcons() {
  state.phase = '拉取设备图标库'
  const resp = await fetch(`${MARKET_BASE}/api/tools?pageCount=2000`, {
    headers: { Accept: 'application/json', Referer: `${MARKET_BASE}/` },
    signal: AbortSignal.timeout(90000),
  })
  if (!resp.ok) throw new Error(`图标库 HTTP ${resp.status}`)
  const raw = await resp.json()
  const list = (Array.isArray(raw) ? raw : raw?.list || []).filter((t) => t && t.svg)
  state.phase = '下载设备图标'
  state.total += list.length
  await mapLimit(list, 5, async (icon) => {
    const source = `le5le:icon:${icon.id}`
    if (await hasSource(source)) {
      state.done += 1
      state.skipped += 1
      return
    }
    try {
      const svg = recolorSvg(icon.svg)
      const buf = Buffer.from(svg, 'utf8')
      const name = `${String(icon.name || icon.id || 'icon').replace(/[\\/:*?"<>|]/g, '_')}.svg`
      await insertAsset(name, 'image/svg+xml', buf, source)
      state.added += 1
    } catch (err) {
      state.errors += 1
      state.lastError = `图标 ${icon.name}: ${err.message}`
    }
    state.done += 1
  })
}

async function importTemplates() {
  state.phase = '拉取模板列表'
  const resp = await fetch(`${MARKET_BASE}/api/data/v/list?current=1&pageSize=1000`, {
    method: 'POST',
    headers: HEADERS,
    body: JSON.stringify({ system: true, template: false }),
    signal: AbortSignal.timeout(60000),
  })
  if (!resp.ok) throw new Error(`模板列表 HTTP ${resp.status}`)
  const json = await resp.json()
  const list = (json?.list || json?.data?.list || []).filter((t) => t && t.image)

  // 先下缩略图
  state.phase = '下载模板缩略图'
  state.total += list.length
  await mapLimit(list, 4, async (t) => importImageUrl(t.image))

  // 再逐个拉详情，把模板里用到的设备图/底图也收进来
  state.phase = '下载模板内的设备图'
  let i = 0
  for (const t of list) {
    i += 1
    state.phase = `下载模板内素材（${i}/${list.length}）`
    try {
      const r = await fetch(`${MARKET_BASE}/api/data/v/get`, {
        method: 'POST',
        headers: HEADERS,
        body: JSON.stringify({ id: t.id }),
        signal: AbortSignal.timeout(30000),
      })
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      const raw = await r.json()
      const data = raw?.data || {}
      const urls = new Set()
      for (const p of Array.isArray(data.pens) ? data.pens : []) {
        if (p?.image && /^https?:/i.test(String(p.image))) urls.add(String(p.image))
      }
      if (data.bkImage && /^https?:/i.test(String(data.bkImage))) urls.add(String(data.bkImage))
      state.total += urls.size
      await mapLimit([...urls], 4, (u) => importImageUrl(u))
      if (state.errors > 0 && state.lastError) {
        /* 单个失败不中断整体 */
      }
    } catch (err) {
      state.errors += 1
      state.lastError = `模板 ${t.name}: ${err.message}`
    }
  }
}

/** 启动一次全量导入；已在跑就返回 started:false */
export function importAll(scope = 'all') {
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
      if (scope === 'templates' || scope === 'all') await importTemplates()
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
