import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DATA_DIR = path.resolve(__dirname, '../data')
mkdirSync(DATA_DIR, { recursive: true })

export const DB_PATH = process.env.DATAV_DB || path.join(DATA_DIR, 'datav.db')

/** 单例连接。node:sqlite 是同步 API,在本地单机场景下性能与一致性都很好。 */
export const db = new DatabaseSync(DB_PATH)

db.exec(`PRAGMA journal_mode = WAL;`)
db.exec(`PRAGMA foreign_keys = ON;`)

export function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS screens (
      id         TEXT PRIMARY KEY,
      name       TEXT    NOT NULL,
      width      INTEGER NOT NULL,
      height     INTEGER NOT NULL,
      doc        TEXT    NOT NULL,
      version    INTEGER NOT NULL DEFAULT 1,
      thumbnail  TEXT,
      created_at TEXT    NOT NULL,
      updated_at TEXT    NOT NULL
    );

    CREATE TABLE IF NOT EXISTS datasets (
      id          TEXT PRIMARY KEY,
      name        TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      type        TEXT NOT NULL,
      sql         TEXT,
      sim         TEXT,
      created_at  TEXT NOT NULL,
      updated_at  TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS assets (
      id         TEXT PRIMARY KEY,
      name       TEXT NOT NULL,
      mime       TEXT NOT NULL,
      data       TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_screens_updated ON screens(updated_at DESC);
  `)
}

/* ------------------------------------------------------------------ *
 * 演示数据表:让大屏开箱即有内容可绑
 * ------------------------------------------------------------------ */

/** 内部表,不允许通过 SQL 查询接口读取 */
export const SYSTEM_TABLES = new Set(['screens', 'datasets', 'assets', 'sqlite_sequence'])

export function seedDemoTables(force = false) {
  const exists = db
    .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'traffic_hourly'`)
    .get()
  if (exists && !force) return

  db.exec(`
    DROP TABLE IF EXISTS traffic_hourly;
    DROP TABLE IF EXISTS region_sales;
    DROP TABLE IF EXISTS device_status;
    DROP TABLE IF EXISTS alert_stream;
    DROP TABLE IF EXISTS service_health;

    CREATE TABLE traffic_hourly (
      hour     INTEGER PRIMARY KEY,
      label    TEXT,
      inbound  INTEGER,
      outbound INTEGER,
      avg_wait REAL
    );
    CREATE TABLE region_sales (
      region  TEXT PRIMARY KEY,
      amount  REAL,
      orders  INTEGER,
      growth  REAL
    );
    CREATE TABLE device_status (
      device   TEXT PRIMARY KEY,
      category TEXT,
      total    INTEGER,
      online   INTEGER,
      rate     REAL
    );
    CREATE TABLE alert_stream (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      level      TEXT,
      source     TEXT,
      message    TEXT,
      happened_at TEXT
    );
    CREATE TABLE service_health (
      service  TEXT PRIMARY KEY,
      score    REAL,
      latency  REAL,
      errors   INTEGER,
      uptime   REAL
    );
  `)

  const insertTraffic = db.prepare(
    `INSERT INTO traffic_hourly (hour, label, inbound, outbound, avg_wait) VALUES (?,?,?,?,?)`
  )
  const base = [820, 460, 380, 520, 1180, 2360, 3180, 2740, 2980, 3260, 3120, 2680, 2260, 2480, 2860, 3020, 3380, 3640, 3220, 2760, 2140, 1620, 1180, 900]
  for (let h = 0; h < 24; h++) {
    const v = base[h]
    insertTraffic.run(h, `${String(h).padStart(2, '0')}:00`, v * 3, Math.round(v * 2.6), Number((1.8 + Math.random() * 2.4).toFixed(1)))
  }

  const insertRegion = db.prepare(`INSERT INTO region_sales (region, amount, orders, growth) VALUES (?,?,?,?)`)
  const regions = [
    ['华东园区', 1286.4, 4820, 12.6],
    ['华南园区', 1042.8, 3960, 8.2],
    ['华北园区', 918.6, 3410, -3.4],
    ['西南园区', 764.2, 2860, 15.8],
    ['华中园区', 632.8, 2410, 6.1],
    ['东北园区', 418.6, 1580, -1.9],
  ]
  for (const r of regions) insertRegion.run(...r)

  const insertDevice = db.prepare(`INSERT INTO device_status (device, category, total, online, rate) VALUES (?,?,?,?,?)`)
  const devices = [
    ['智能照明', 'iot', 486, 472],
    ['环境监测', 'iot', 212, 203],
    ['门禁闸机', 'security', 168, 165],
    ['视频监控', 'security', 352, 341],
    ['充电桩', 'energy', 96, 88],
    ['能源表计', 'energy', 640, 628],
  ]
  for (const [name, cat, total, online] of devices) {
    insertDevice.run(name, cat, total, online, Number(((online / total) * 100).toFixed(2)))
  }

  const insertAlert = db.prepare(`INSERT INTO alert_stream (level, source, message, happened_at) VALUES (?,?,?,?)`)
  const alerts = [
    ['严重', 'A栋配电房', '回路 3# 电流超限 92.4A,已自动降载'],
    ['警告', '地下车库', 'CO 浓度 18ppm,通风机组已启动'],
    ['提示', '南门闸机', '早高峰通行 1260 人次/小时'],
    ['警告', 'B栋电梯', '运行异响检测,建议 24h 内巡检'],
    ['提示', '光伏阵列', '今日发电量 428.6 kWh,达成率 104%'],
    ['严重', '消防主机', '3 层烟感离线,已派单至值班工程师'],
    ['提示', '访客系统', '今日预约 186 人,到访 142 人'],
    ['警告', '水表 2#', '夜间流量异常 +23%,疑似渗漏'],
    ['提示', '充电区', '快充桩 8# 已完成 12 次充电'],
    ['警告', '空调机组 5#', '回风温度偏差 3.2℃,自动调节中'],
  ]
  const now = Date.now()
  alerts.forEach(([level, source, message], i) => {
    insertAlert.run(level, source, message, new Date(now - i * 137_000).toISOString())
  })

  const insertHealth = db.prepare(`INSERT INTO service_health (service, score, latency, errors, uptime) VALUES (?,?,?,?,?)`)
  const services = [
    ['通行鉴权服务', 96.8, 42, 3, 99.98],
    ['能源采集服务', 93.2, 68, 8, 99.92],
    ['视频分析服务', 89.6, 124, 21, 99.81],
    ['访客预约服务', 97.4, 36, 1, 99.99],
    ['告警推送服务', 92.1, 78, 12, 99.88],
  ]
  for (const s of services) insertHealth.run(...s)
}

export function listUserTables() {
  const rows = db
    .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`)
    .all()
  return rows
    .filter((r) => !SYSTEM_TABLES.has(r.name))
    .map((r) => {
      const cols = db.prepare(`PRAGMA table_info(${quoteIdent(r.name)})`).all()
      const count = db.prepare(`SELECT COUNT(*) AS c FROM ${quoteIdent(r.name)}`).get()
      return {
        name: r.name,
        rows: count?.c ?? 0,
        columns: cols.map((c) => ({ name: c.name, type: c.type })),
      }
    })
}

export function quoteIdent(name) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error(`非法标识符: ${name}`)
  return `"${name}"`
}
