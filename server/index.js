import express from 'express'
import { db, initSchema, seedDemoTables, listUserTables } from './db.js'
import { buildDemoDoc, buildBlankDoc, buildDemoDatasets } from './demo.js'
import { runDataset, runSql, listTables, HttpError } from './query.js'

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

initSchema()
seedDemoTables()

/* ------------------------------------------------------------------ *
 * 种子数据:首次启动时写入演示大屏与数据集
 * ------------------------------------------------------------------ */

function bootstrapDemo() {
  const screenCount = db.prepare(`SELECT COUNT(*) AS c FROM screens`).get()
  const now = new Date().toISOString()

  if (Number(screenCount?.c ?? 0) === 0) {
    const demoId = 'sc_demo_park'
    const demoDoc = buildDemoDoc(demoId)
    db.prepare(
      `INSERT INTO screens (id, name, width, height, doc, version, thumbnail, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?)`
    ).run(demoId, demoDoc.name, demoDoc.width, demoDoc.height, JSON.stringify(demoDoc), 1, null, now, now)

    const blankId = 'sc_blank'
    const blankDoc = buildBlankDoc(blankId, '空白大屏')
    db.prepare(
      `INSERT INTO screens (id, name, width, height, doc, version, thumbnail, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?)`
    ).run(blankId, blankDoc.name, blankDoc.width, blankDoc.height, JSON.stringify(blankDoc), 1, null, now, now)
  }

  const dsCount = db.prepare(`SELECT COUNT(*) AS c FROM datasets`).get()
  if (Number(dsCount?.c ?? 0) === 0) {
    const ins = db.prepare(
      `INSERT INTO datasets (id, name, description, type, sql, sim, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?)`
    )
    for (const d of buildDemoDatasets()) {
      ins.run(d.id, d.name, d.description, d.type, d.sql ?? null, d.sim ? JSON.stringify(d.sim) : null, d.createdAt, d.updatedAt)
    }
  }
}
bootstrapDemo()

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
  res.json({ ok: true, db: 'sqlite', time: new Date().toISOString() })
})

app.get('/api/screens', (req, res) => {
  const rows = db.prepare(`SELECT * FROM screens ORDER BY updated_at DESC`).all()
  res.json({ items: rows.map(screenMeta) })
})

app.post('/api/screens', (req, res) => {
  const { name = '未命名大屏', width = 1920, height = 1080, template = 'blank' } = req.body || {}
  const id = `sc_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
  const doc = template === 'demo' ? buildDemoDoc(id, name) : buildBlankDoc(id, name)
  doc.width = Number(width) || 1920
  doc.height = Number(height) || 1080
  doc.name = name
  const now = new Date().toISOString()
  db.prepare(
    `INSERT INTO screens (id, name, width, height, doc, version, thumbnail, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?)`
  ).run(id, name, doc.width, doc.height, JSON.stringify(doc), 1, null, now, now)
  res.status(201).json({ id, doc })
})

app.get('/api/screens/:id', (req, res, next) => {
  const row = db.prepare(`SELECT * FROM screens WHERE id = ?`).get(req.params.id)
  if (!row) return next(new HttpError(404, '大屏不存在'))
  res.json({ ...row, doc: JSON.parse(row.doc) })
})

app.put('/api/screens/:id', (req, res, next) => {
  const row = db.prepare(`SELECT * FROM screens WHERE id = ?`).get(req.params.id)
  if (!row) return next(new HttpError(404, '大屏不存在'))
  const { doc, version, thumbnail } = req.body || {}
  if (!doc) return next(new HttpError(400, '缺少 doc'))
  // 乐观锁:客户端版本落后时拒绝,避免多标签页互相覆盖
  if (typeof version === 'number' && version !== row.version) {
    return next(new HttpError(409, `版本冲突:服务端为 v${row.version},提交的是 v${version}。请刷新后重试`))
  }
  const nextVersion = row.version + 1
  const now = new Date().toISOString()
  db.prepare(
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
})

app.patch('/api/screens/:id', (req, res, next) => {
  const row = db.prepare(`SELECT * FROM screens WHERE id = ?`).get(req.params.id)
  if (!row) return next(new HttpError(404, '大屏不存在'))
  const now = new Date().toISOString()
  db.prepare(
    `UPDATE screens SET name = COALESCE(?, name), thumbnail = COALESCE(?, thumbnail), updated_at = ? WHERE id = ?`
  ).run(req.body?.name ?? null, req.body?.thumbnail ?? null, now, req.params.id)
  res.json({ ok: true })
})

app.post('/api/screens/:id/duplicate', (req, res, next) => {
  const row = db.prepare(`SELECT * FROM screens WHERE id = ?`).get(req.params.id)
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
  db.prepare(
    `INSERT INTO screens (id, name, width, height, doc, version, thumbnail, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?)`
  ).run(id, doc.name, doc.width, doc.height, JSON.stringify(doc), 1, row.thumbnail, now, now)
  res.status(201).json({ id })
})

app.delete('/api/screens/:id', (req, res) => {
  db.prepare(`DELETE FROM screens WHERE id = ?`).run(req.params.id)
  res.json({ ok: true })
})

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

app.get('/api/datasets', (req, res) => {
  res.json({ items: db.prepare(`SELECT * FROM datasets ORDER BY name`).all().map(dsOut) })
})

app.post('/api/datasets', (req, res, next) => {
  const { name, description = '', type = 'sql', sql = '', sim = null } = req.body || {}
  if (!name) return next(new HttpError(400, '数据集名称必填'))
  const id = `ds_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
  const now = new Date().toISOString()
  db.prepare(
    `INSERT INTO datasets (id, name, description, type, sql, sim, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)`
  ).run(id, name, description, type, type === 'sim' ? null : sql, sim ? JSON.stringify(sim) : null, now, now)
  res.status(201).json({ id })
})

app.put('/api/datasets/:id', (req, res, next) => {
  const row = db.prepare(`SELECT * FROM datasets WHERE id = ?`).get(req.params.id)
  if (!row) return next(new HttpError(404, '数据集不存在'))
  const { name, description, type, sql, sim } = req.body || {}
  const now = new Date().toISOString()
  db.prepare(
    `UPDATE datasets SET name=?, description=?, type=?, sql=?, sim=?, updated_at=? WHERE id=?`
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
})

app.delete('/api/datasets/:id', (req, res) => {
  db.prepare(`DELETE FROM datasets WHERE id = ?`).run(req.params.id)
  res.json({ ok: true })
})

app.post('/api/datasets/:id/run', (req, res, next) => {
  const row = db.prepare(`SELECT * FROM datasets WHERE id = ?`).get(req.params.id)
  if (!row) return next(new HttpError(404, '数据集不存在'))
  try {
    const frame = runDataset(dsOut(row))
    res.json(frame)
  } catch (err) {
    next(new HttpError(400, `查询失败:${err.message}`))
  }
})

app.post('/api/query', (req, res, next) => {
  try {
    res.json(runSql(req.body?.sql))
  } catch (err) {
    next(new HttpError(400, `查询失败:${err.message}`))
  }
})

app.get('/api/meta/tables', (req, res) => {
  res.json({ items: listTables() })
})

/* ------------------------------------------------------------------ *
 * 图片资源
 * ------------------------------------------------------------------ */

app.post('/api/assets', (req, res, next) => {
  const { name = 'image', mime = 'image/png', data } = req.body || {}
  if (!data) return next(new HttpError(400, '缺少图片数据'))
  const id = `as_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
  db.prepare(`INSERT INTO assets (id, name, mime, data, created_at) VALUES (?,?,?,?,?)`).run(
    id,
    name,
    mime,
    data,
    new Date().toISOString()
  )
  res.status(201).json({ id, url: `/api/assets/${id}` })
})

app.get('/api/assets/:id', (req, res, next) => {
  const row = db.prepare(`SELECT * FROM assets WHERE id = ?`).get(req.params.id)
  if (!row) return next(new HttpError(404, '资源不存在'))
  const base64 = String(row.data).replace(/^data:[^;]+;base64,/, '')
  res.setHeader('Content-Type', row.mime)
  res.setHeader('Cache-Control', 'public, max-age=31536000')
  res.send(Buffer.from(base64, 'base64'))
})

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

app.listen(PORT, '127.0.0.1', () => {
  console.log(`\n  ⚡ DataV API  http://127.0.0.1:${PORT}`)
  console.log(`     SQLite    ${process.env.DATAV_DB || 'data/datav.db'}`)
  console.log(`     数据表     ${listUserTables().map((t) => t.name).join(', ') || '(空)'}\n`)
})
