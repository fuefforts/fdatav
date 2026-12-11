import { db, quoteIdent } from './db.js'

const MAX_ROWS = 2000

/* ------------------------------------------------------------------ *
 * SQL 只读执行
 * ------------------------------------------------------------------ */

export function assertReadOnly(sqlRaw) {
  const sql = String(sqlRaw || '').trim()
  if (!sql) throw new HttpError(400, 'SQL 不能为空')
  // 去掉注释后判断首关键字
  const stripped = sql.replace(/--[^\n]*/g, ' ').replace(/\/\*[\s\S]*?\*\//g, ' ').trim()
  if (!/^(select|with)\b/i.test(stripped)) {
    throw new HttpError(400, '只允许执行 SELECT / WITH 查询')
  }
  // 拒绝多语句
  const body = stripped.replace(/;\s*$/, '')
  if (body.includes(';')) throw new HttpError(400, '一次只能执行一条查询语句')
  if (/\b(insert|update|delete|drop|alter|create|replace|attach|pragma|vacuum)\b/i.test(body)) {
    throw new HttpError(400, '查询中包含写操作关键字,已被拒绝')
  }
  let final = body
  if (!/\blimit\b/i.test(final)) final += ` LIMIT ${MAX_ROWS}`
  return final
}

export function inferType(v) {
  if (typeof v === 'number') return 'number'
  if (typeof v === 'bigint') return 'number'
  if (typeof v === 'boolean') return 'number'
  return 'string'
}

export function toFrame(rows, source) {
  const columns = []
  const seen = new Map()
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      if (!seen.has(key)) {
        seen.set(key, true)
        columns.push({ key, label: key, type: inferType(row[key]) })
      }
    }
  }
  // 用前 20 行修正列类型
  for (const col of columns) {
    const sample = rows.slice(0, 20).find((r) => r[col.key] != null)
    if (sample) col.type = inferType(sample[col.key])
  }
  const normalized = rows.map((r) => {
    const out = {}
    for (const col of columns) {
      const v = r[col.key]
      out[col.key] = typeof v === 'bigint' ? Number(v) : v
    }
    return out
  })
  return { columns, rows: normalized, source, fetchedAt: Date.now() }
}

export function runSql(sql, source = 'sql') {
  const safe = assertReadOnly(sql)
  const rows = db.prepare(safe).all()
  return toFrame(rows, source)
}

/* ------------------------------------------------------------------ *
 * 模拟数据生成器(随机游走)—— 用于演示实时刷新
 * ------------------------------------------------------------------ */

const simState = new Map()

export function runSim(dataset) {
  const cfg = typeof dataset.sim === 'string' ? JSON.parse(dataset.sim || '{}') : dataset.sim || {}
  const series = cfg.series?.length ? cfg.series : ['value']
  const points = Math.max(2, Math.min(cfg.points || 24, 500))
  const min = cfg.min ?? 0
  const max = cfg.max ?? 100
  const drift = cfg.drift ?? 0.08
  const step = cfg.stepSeconds ?? 300
  const range = max - min

  /**
   * 平滑基线:两个正弦叠加,模拟"双高峰"的流量曲线。
   * 每个数据集有自己的相位偏移,多个模拟数据集不会长得一模一样。
   */
  const baseline = (i) => {
    const t = i / Math.max(1, points - 1)
    const phase = cfg.phase ?? 0
    const a = 0.5 + 0.5 * Math.sin(t * Math.PI * 2 - Math.PI / 2 + phase)
    const b = 0.5 + 0.5 * Math.sin(t * Math.PI * 6 + 0.6 + phase)
    return 0.14 + 0.6 * a + 0.26 * b
  }

  let state = simState.get(dataset.id)
  if (!state || state.series.length !== series.length || state.points !== points) {
    state = {
      points,
      series,
      cursor: 0,
      values: series.map((_, s) =>
        Array.from({ length: points }, (_, i) => {
          const noise = (Math.random() - 0.5) * 0.06
          return min + range * Math.max(0, Math.min(1, baseline(i + s * 1.7) + noise))
        })
      ),
    }
    simState.set(dataset.id, state)
  }

  // 每次调用整体左移一格并追加一个新点 —— 曲线看起来在"流动"
  for (let s = 0; s < series.length; s++) {
    const arr = state.values[s]
    const noise = (Math.random() - 0.5) * range * drift
    const next = Math.max(min, Math.min(max, min + range * baseline(state.cursor + points + s * 1.7) + noise))
    arr.push(next)
    arr.shift()
  }
  state.cursor += 1

  const now = Date.now()
  const rows = []
  for (let i = 0; i < points; i++) {
    const row = {}
    if (cfg.timeAxis !== false) {
      const t = new Date(now - (points - 1 - i) * step * 1000)
      row.label = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`
    } else {
      row.label = String(i + 1)
    }
    series.forEach((name, s) => {
      row[name] = Math.round(state.values[s][i] * 10) / 10
    })
    rows.push(row)
  }

  const columns = [
    ...(cfg.timeAxis !== false ? [{ key: 'label', label: '时间', type: 'string' }] : []),
    ...series.map((name) => ({ key: name, label: name, type: 'number' })),
  ]
  return { columns, rows, source: `sim:${dataset.name}`, fetchedAt: Date.now() }
}

export function runDataset(dataset) {
  if (dataset.type === 'sim') return runSim(dataset)
  return runSql(dataset.sql, dataset.name)
}

export function listTables() {
  const rows = db
    .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name`)
    .all()
  return rows
    .filter((r) => !['screens', 'datasets', 'assets'].includes(r.name))
    .map((r) => {
      const cols = db.prepare(`PRAGMA table_info(${quoteIdent(r.name)})`).all()
      const c = db.prepare(`SELECT COUNT(*) AS c FROM ${quoteIdent(r.name)}`).get()
      return {
        name: r.name,
        rows: Number(c?.c ?? 0),
        columns: cols.map((x) => ({ name: x.name, type: x.type })),
      }
    })
}

export class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
