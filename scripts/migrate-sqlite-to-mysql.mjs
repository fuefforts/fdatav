/**
 * 一次性迁移：把老的 SQLite 数据（data/datav.db）搬进 MySQL。
 * 只搬结构化数据（大屏 / 数据集 / 素材元数据）；图片本来就是文件，不用动。
 * 可重复执行：已存在的行跳过（INSERT IGNORE）。
 */
import { DatabaseSync } from 'node:sqlite'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DB_NAME, MYSQL_CONFIG, initSchema, pool } from '../server/db.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const SQLITE = process.env.DATAV_SQLITE || path.resolve(__dirname, '../data/datav.db')

if (!existsSync(SQLITE)) {
  console.log(`没有找到 SQLite 文件（${SQLITE}），跳过迁移`)
  process.exit(0)
}

await initSchema()
const src = new DatabaseSync(SQLITE, { readOnly: true })

async function copy(table, columns, mapper = (r) => columns.map((c) => r[c] ?? null)) {
  let rows = []
  try {
    rows = src.prepare(`SELECT * FROM ${table}`).all()
  } catch {
    console.log(`  跳过 ${table}（源表不存在）`)
    return 0
  }
  let n = 0
  for (const r of rows) {
    const values = mapper(r)
    const placeholders = columns.map(() => '?').join(',')
    const [res] = await pool.query(
      `INSERT IGNORE INTO ${table} (${columns.join(',')}) VALUES (${placeholders})`,
      values
    )
    if (res.affectedRows) n += 1
  }
  console.log(`  ${table}: 源 ${rows.length} 行 → 新插入 ${n} 行`)
  return n
}

console.log(`迁移 SQLite → MySQL ${MYSQL_CONFIG.host}:${MYSQL_CONFIG.port}/${DB_NAME}`)

await copy('screens', ['id', 'name', 'width', 'height', 'doc', 'version', 'thumbnail', 'created_at', 'updated_at'])
await copy('datasets', ['id', 'name', 'description', 'type', '`sql`', 'sim', 'created_at', 'updated_at'], (r) => [
  r.id,
  r.name,
  r.description,
  r.type,
  r.sql ?? null,
  r.sim ?? null,
  r.created_at,
  r.updated_at,
])
await copy('assets', ['id', 'name', 'mime', 'data', 'source', 'path', 'size', 'created_at'], (r) => [
  r.id,
  r.name,
  r.mime,
  '',
  r.source ?? null,
  r.path ?? null,
  r.size ?? null,
  r.created_at,
])

const [[s]] = await pool.query(`SELECT COUNT(*) AS c FROM screens`)
const [[d]] = await pool.query(`SELECT COUNT(*) AS c FROM datasets`)
const [[a]] = await pool.query(`SELECT COUNT(*) AS c FROM assets`)
console.log(`完成：screens ${s.c} · datasets ${d.c} · assets ${a.c}`)
await pool.end()
src.close()
