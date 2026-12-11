import { mkdirSync, existsSync, writeFileSync, readFileSync, unlinkSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { db } from './db.js'

/**
 * 图片素材存磁盘，SQLite 只存元数据（id / 名称 / mime / 路径 / 大小 / 来源）。
 * 好处：数据库不再被 base64 撑大，备份/清理素材直接操作文件即可。
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const ASSETS_DIR = process.env.DATAV_ASSETS || path.resolve(__dirname, '../web/public/assets')
mkdirSync(ASSETS_DIR, { recursive: true })

const EXT_BY_MIME = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'image/avif': 'avif',
  'image/bmp': 'bmp',
  'image/x-icon': 'ico',
}

export function extFor(mime, name = '') {
  const m = String(mime || '').toLowerCase()
  if (EXT_BY_MIME[m]) return EXT_BY_MIME[m]
  const ext = String(name).toLowerCase().match(/\.([a-z0-9]{2,5})$/)
  if (ext) return ext[1]
  return 'bin'
}

/** 写文件，返回相对文件名 */
export function writeAssetFile(id, mime, buf, name) {
  const file = `${id}.${extFor(mime, name)}`
  writeFileSync(path.join(ASSETS_DIR, file), buf)
  return file
}

/** 读文件；老数据（还压在 data 列里）做兼容回退 */
export function readAssetBuffer(row) {
  if (row?.path) {
    const abs = path.join(ASSETS_DIR, row.path)
    if (existsSync(abs)) return readFileSync(abs)
  }
  if (row?.data) {
    const base64 = String(row.data).replace(/^data:[^;]+;base64,/, '')
    return Buffer.from(base64, 'base64')
  }
  return null
}

export function deleteAssetFile(row) {
  if (!row?.path) return
  const abs = path.join(ASSETS_DIR, row.path)
  try {
    if (existsSync(abs)) unlinkSync(abs)
  } catch {
    /* 文件删不掉不影响数据库清理 */
  }
}

export function assetFilePath(row) {
  return row?.path ? path.join(ASSETS_DIR, row.path) : null
}

/** 把 data 列里的 base64 老数据搬到磁盘（MySQL 库里通常没有，跑一次空转） */
export async function migrateAssetsToFiles(log = () => {}) {
  const rows = await db
    .prepare(`SELECT id, name, mime, data, path FROM assets WHERE data IS NOT NULL AND data <> ''`)
    .all()
  let migrated = 0
  let bytes = 0
  for (const row of rows) {
    try {
      const base64 = String(row.data).replace(/^data:[^;]+;base64,/, '')
      const buf = Buffer.from(base64, 'base64')
      if (!buf.length) continue
      let file = row.path
      if (!file || !existsSync(path.join(ASSETS_DIR, file))) {
        file = writeAssetFile(row.id, row.mime, buf, row.name)
      }
      await db.prepare(`UPDATE assets SET path = ?, size = ?, data = '' WHERE id = ?`).run(file, buf.length, row.id)
      migrated += 1
      bytes += buf.length
    } catch (err) {
      log(`迁移失败 ${row.id}: ${err.message}`)
    }
  }
  if (migrated > 0) {
    log(`素材迁到磁盘：${migrated} 张 / ${(bytes / 1024 / 1024).toFixed(1)} MB`)
  }
  return { migrated, bytes }
}

/** 素材库统计 */
export async function assetStats() {
  const row = (await db.prepare(`SELECT COUNT(*) AS c, COALESCE(SUM(size), 0) AS bytes FROM assets`).get()) || {}
  return { count: Number(row.c) || 0, bytes: Number(row.bytes) || 0, dir: ASSETS_DIR }
}
