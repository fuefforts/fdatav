import mysql from 'mysql2/promise'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * 数据存储改成 MySQL（本机 8.0）。
 * 连接信息优先读 data/mysql.json，其次环境变量，最后回落到 localhost 默认值。
 *
 * 对外仍然暴露一个轻量的 prepare(sql).all()/get()/run() 接口（都是 async），
 * 这样上层路由的写法跟原来接近，只是要多 await。
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const CONFIG_FILE = process.env.DATAV_MYSQL_CONFIG || path.resolve(__dirname, '../data/mysql.json')

function loadConfig() {
  let cfg = { host: '127.0.0.1', port: 3306, user: 'root', password: '', database: 'datav' }
  try {
    if (existsSync(CONFIG_FILE)) cfg = { ...cfg, ...JSON.parse(readFileSync(CONFIG_FILE, 'utf8')) }
  } catch {
    /* 配置文件坏了就用默认值 */
  }
  cfg.host = process.env.DATAV_MYSQL_HOST || cfg.host
  cfg.port = Number(process.env.DATAV_MYSQL_PORT || cfg.port)
  cfg.user = process.env.DATAV_MYSQL_USER || cfg.user
  cfg.password = process.env.DATAV_MYSQL_PASSWORD ?? cfg.password
  cfg.database = process.env.DATAV_MYSQL_DB || cfg.database
  return cfg
}

export const MYSQL_CONFIG = loadConfig()
export const DB_NAME = MYSQL_CONFIG.database

export const pool = mysql.createPool({
  ...MYSQL_CONFIG,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  charset: 'utf8mb4',
  dateStrings: true,
  supportBigNumbers: true,
})

function normalizeArgs(args) {
  const flat = args.length === 1 && Array.isArray(args[0]) ? args[0] : args
  return flat.map((v) => (v === undefined ? null : v))
}

/** 兼容 sqlite 的写法：db.prepare(sql).all(...)/get(...)/run(...)，只是全部返回 Promise */
export function prepare(sql) {
  return {
    async all(...args) {
      const [rows] = await pool.query(sql, normalizeArgs(args))
      return rows
    },
    async get(...args) {
      const [rows] = await pool.query(sql, normalizeArgs(args))
      return rows[0]
    },
    async run(...args) {
      const [r] = await pool.query(sql, normalizeArgs(args))
      return { changes: r.affectedRows, insertId: r.insertId }
    },
  }
}

export const db = { prepare }

export function quoteIdent(name) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error(`非法标识符: ${name}`)
  return `\`${name}\``
}

/** 内部表：不允许通过 SQL 查询接口读取 */
export const SYSTEM_TABLES = new Set(['screens', 'datasets', 'assets', 'scenes2d', 'templates'])

const DDL = [
  `CREATE TABLE IF NOT EXISTS screens (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    width INT NOT NULL,
    height INT NOT NULL,
    doc LONGTEXT NOT NULL,
    version INT NOT NULL DEFAULT 1,
    thumbnail LONGTEXT NULL,
    created_at VARCHAR(32) NOT NULL,
    updated_at VARCHAR(32) NOT NULL,
    KEY idx_screens_updated (updated_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS datasets (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    description TEXT NOT NULL,
    type VARCHAR(16) NOT NULL,
    \`sql\` LONGTEXT NULL,
    sim LONGTEXT NULL,
    created_at VARCHAR(32) NOT NULL,
    updated_at VARCHAR(32) NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS templates (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    category VARCHAR(64) NOT NULL DEFAULT '',
    preview VARCHAR(1024) NOT NULL DEFAULT '',
    views INT NOT NULL DEFAULT 0,
    stars INT NOT NULL DEFAULT 0,
    owner VARCHAR(64) NOT NULL DEFAULT '',
    width INT NOT NULL DEFAULT 1920,
    height INT NOT NULL DEFAULT 1080,
    nodes INT NOT NULL DEFAULT 0,
    raw LONGTEXT NOT NULL,
    doc LONGTEXT NULL,
    updated_at VARCHAR(32) NOT NULL DEFAULT '',
    created_at VARCHAR(32) NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS scenes2d (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    category VARCHAR(64) NOT NULL DEFAULT '',
    preview VARCHAR(1024) NOT NULL DEFAULT '',
    views INT NOT NULL DEFAULT 0,
    stars INT NOT NULL DEFAULT 0,
    price VARCHAR(16) NOT NULL DEFAULT '',
    owner VARCHAR(64) NOT NULL DEFAULT '',
    width INT NOT NULL DEFAULT 1920,
    height INT NOT NULL DEFAULT 1080,
    nodes INT NOT NULL DEFAULT 0,
    raw LONGTEXT NOT NULL,
    doc LONGTEXT NULL,
    updated_at VARCHAR(32) NOT NULL DEFAULT '',
    created_at VARCHAR(32) NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS assets (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    mime VARCHAR(80) NOT NULL,
    data LONGTEXT NOT NULL DEFAULT (''),
    source VARCHAR(768) NULL,
    path VARCHAR(255) NULL,
    size INT NULL,
    created_at VARCHAR(32) NOT NULL,
    KEY idx_assets_source (source),
    KEY idx_assets_created (created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
]

export async function initSchema() {
  const admin = await mysql.createConnection({
    host: MYSQL_CONFIG.host,
    port: MYSQL_CONFIG.port,
    user: MYSQL_CONFIG.user,
    password: MYSQL_CONFIG.password,
  })
  try {
    await admin.query(
      `CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    )
  } finally {
    await admin.end()
  }
  for (const sql of DDL) await pool.query(sql)
  // 旧库升级：场景缩略图地址可能超过 255 字符
  try {
    await pool.query(`ALTER TABLE scenes2d MODIFY COLUMN preview VARCHAR(1024) NOT NULL DEFAULT ''`)
  } catch {
    /* 表不存在时忽略 */
  }
  try {
    await pool.query(`ALTER TABLE scenes2d ADD COLUMN doc LONGTEXT NULL`)
  } catch {
    /* 已经有这一列就忽略 */
  }
}

/* ------------------------------------------------------------------ *
 * 演示数据表：让大屏开箱即有内容可绑
 * ------------------------------------------------------------------ */

const DEMO_DDL = [
  `CREATE TABLE IF NOT EXISTS traffic_hourly (
    hour INT PRIMARY KEY, label VARCHAR(16), inbound INT, outbound INT, avg_wait DOUBLE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS region_sales (
    region VARCHAR(64) PRIMARY KEY, amount DOUBLE, orders INT, growth DOUBLE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS device_status (
    device VARCHAR(64) PRIMARY KEY, category VARCHAR(32), total INT, online INT, rate DOUBLE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS alert_stream (
    id INT AUTO_INCREMENT PRIMARY KEY, level VARCHAR(16), source VARCHAR(64), message VARCHAR(255), happened_at VARCHAR(32)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS service_health (
    service VARCHAR(64) PRIMARY KEY, score DOUBLE, latency DOUBLE, errors INT, uptime DOUBLE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
]

export async function seedDemoTables(force = false) {
  for (const sql of DEMO_DDL) await pool.query(sql)
  if (force) {
    for (const t of ['traffic_hourly', 'region_sales', 'device_status', 'alert_stream', 'service_health']) {
      await pool.query(`TRUNCATE TABLE ${quoteIdent(t)}`)
    }
  }
  const [rows] = await pool.query(`SELECT COUNT(*) AS c FROM traffic_hourly`)
  if (Number(rows[0]?.c ?? 0) > 0) return

  const base = [820, 460, 380, 520, 1180, 2360, 3180, 2740, 2980, 3260, 3120, 2680, 2260, 2480, 2860, 3020, 3380, 3640, 3220, 2760, 2140, 1620, 1180, 900]
  const traffic = base.map((v, h) => [
    h,
    `${String(h).padStart(2, '0')}:00`,
    v * 3,
    Math.round(v * 2.6),
    Number((1.8 + Math.random() * 2.4).toFixed(1)),
  ])
  await pool.query(`INSERT INTO traffic_hourly (hour, label, inbound, outbound, avg_wait) VALUES ?`, [traffic])

  const regions = [
    ['华东园区', 1286.4, 4820, 12.6],
    ['华南园区', 1042.8, 3960, 8.2],
    ['华北园区', 918.6, 3410, -3.4],
    ['西南园区', 764.2, 2860, 15.8],
    ['华中园区', 632.8, 2410, 6.1],
    ['东北园区', 418.6, 1580, -1.9],
  ]
  await pool.query(`INSERT INTO region_sales (region, amount, orders, growth) VALUES ?`, [regions])

  const devices = [
    ['智能照明', 'iot', 486, 472],
    ['环境监测', 'iot', 212, 203],
    ['门禁闸机', 'security', 168, 165],
    ['视频监控', 'security', 352, 341],
    ['充电桩', 'energy', 96, 88],
    ['能源表计', 'energy', 640, 628],
  ].map(([name, cat, total, online]) => [name, cat, total, online, Number(((online / total) * 100).toFixed(2))])
  await pool.query(`INSERT INTO device_status (device, category, total, online, rate) VALUES ?`, [devices])

  const now = Date.now()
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
  ].map(([level, source, message], i) => [level, source, message, new Date(now - i * 137_000).toISOString()])
  await pool.query(`INSERT INTO alert_stream (level, source, message, happened_at) VALUES ?`, [alerts])

  const services = [
    ['通行鉴权服务', 96.8, 42, 3, 99.98],
    ['能源采集服务', 93.2, 68, 8, 99.92],
    ['视频分析服务', 89.6, 124, 21, 99.81],
    ['访客预约服务', 97.4, 36, 1, 99.99],
    ['告警推送服务', 92.1, 78, 12, 99.88],
  ]
  await pool.query(`INSERT INTO service_health (service, score, latency, errors, uptime) VALUES ?`, [services])
}

export async function listUserTables() {
  const [tables] = await pool.query(
    `SELECT table_name AS name FROM information_schema.tables
     WHERE table_schema = ? AND table_type = 'BASE TABLE' ORDER BY table_name`,
    [DB_NAME]
  )
  const out = []
  for (const t of tables) {
    if (SYSTEM_TABLES.has(t.name)) continue
    const [cols] = await pool.query(
      `SELECT column_name AS name, data_type AS type FROM information_schema.columns
       WHERE table_schema = ? AND table_name = ? ORDER BY ordinal_position`,
      [DB_NAME, t.name]
    )
    const [cnt] = await pool.query(`SELECT COUNT(*) AS c FROM ${quoteIdent(t.name)}`)
    out.push({ name: t.name, rows: Number(cnt[0]?.c ?? 0), columns: cols.map((c) => ({ name: c.name, type: c.type })) })
  }
  return out
}
