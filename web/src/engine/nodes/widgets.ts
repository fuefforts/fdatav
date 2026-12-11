import type { SceneNode } from '../../types'
import type { RenderEnv } from '../env'
import { resolveFrame } from '../env'
import { withAlpha } from '../paint'
import { formatCompact, formatNumber, measureWidth, truncate } from '../text'
import { clamp, easeOutCubic } from '../geometry'
import {
  drawEmptyState,
  drawGlowText,
  drawPanelBackground,
  introProgress,
  levelColor,
  safeNum,
} from './shared'

/* ------------------------------------------------------------------ *
 * 指标卡 KPI
 * ------------------------------------------------------------------ */

export function drawKpi(ctx: CanvasRenderingContext2D, node: SceneNode, env: RenderEnv) {
  const { w, h } = node
  const p = node.props || {}
  drawPanelBackground(ctx, node, w, h)
  const accent = p.accent || env.theme.primary
  const intro = easeOutCubic(introProgress(node, env, 900))

  // 左侧竖条
  ctx.save()
  const barGrad = ctx.createLinearGradient(0, h * 0.2, 0, h * 0.8)
  barGrad.addColorStop(0, withAlpha(accent, 0))
  barGrad.addColorStop(0.5, accent)
  barGrad.addColorStop(1, withAlpha(accent, 0))
  ctx.fillStyle = barGrad
  ctx.fillRect(0, h * 0.18, 2.5, h * 0.64)
  ctx.restore()

  // 装饰纹理:底部波形
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, h * 0.55, w, h * 0.45)
  ctx.clip()
  const waves = Math.max(2, Math.floor(w / 34))
  ctx.strokeStyle = withAlpha(accent, 0.1)
  ctx.lineWidth = 1
  for (let i = 0; i < waves; i++) {
    const x0 = -20 + (i * (w + 40)) / waves
    ctx.beginPath()
    ctx.moveTo(x0, h - (env.t / 60 + i * 13) % (h * 0.35))
    ctx.lineTo(x0 + 14, h - ((env.t / 60 + i * 13) % (h * 0.35)) + 6)
    ctx.stroke()
  }
  ctx.restore()

  const padX = 16
  // 标签
  ctx.save()
  ctx.font = `500 12px "HarmonyOS Sans SC","PingFang SC",system-ui,sans-serif`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = withAlpha(env.theme.text, 0.6)
  ctx.fillText(truncate(ctx, String(p.label ?? '指标名称'), w - padX * 2, ctx.font), padX, 22)
  ctx.restore()

  // 数值:绑定数据集时按聚合方式取值,否则用 props.value
  const frame = resolveFrame(node, env)
  let rawValue = p.value ?? 0
  if (frame && frame.rows.length) {
    const key = p.valueField || frame.columns.find((c) => c.type === 'number')?.key
    const vals = key ? frame.rows.map((r) => safeNum(r[key])).filter((v) => Number.isFinite(v)) : []
    const agg = p.aggregate || 'sum'
    if (agg === 'count') rawValue = frame.rows.length
    else if (vals.length) {
      const sum = vals.reduce((a, b) => a + b, 0)
      rawValue =
        agg === 'avg' ? sum / vals.length : agg === 'max' ? Math.max(...vals) : agg === 'min' ? Math.min(...vals) : agg === 'first' ? vals[0] : sum
    }
  }
  const decimals = p.decimals ?? 0
  const numValue = safeNum(rawValue) * intro
  const valueSize = p.valueSize ?? clamp(h * 0.36, 20, 54)
  const valueText = formatNumber(numValue, decimals)
  const unit = String(p.unit ?? '')

  ctx.save()
  ctx.font = `700 ${valueSize}px "DIN Alternate","Oswald","Bahnschrift",system-ui,sans-serif`
  const unitW = unit ? measureWidth(ctx, unit, `500 12px "HarmonyOS Sans SC",system-ui,sans-serif`) : 0
  const maxTextW = w - padX * 2 - unitW - 8
  let finalSize = valueSize
  while (finalSize > 14 && measureWidth(ctx, valueText, `700 ${finalSize}px "DIN Alternate",system-ui,sans-serif`) > maxTextW) {
    finalSize -= 1
  }
  const valueY = h * 0.52
  ctx.font = `700 ${finalSize}px "DIN Alternate","Oswald","Bahnschrift",system-ui,sans-serif`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.shadowColor = withAlpha(accent, 0.75)
  ctx.shadowBlur = 18
  const grad = ctx.createLinearGradient(0, valueY - finalSize / 2, 0, valueY + finalSize / 2)
  grad.addColorStop(0, '#FFFFFF')
  grad.addColorStop(1, accent)
  ctx.fillStyle = grad
  ctx.fillText(valueText, padX, valueY)
  const valueW = Math.min(ctx.measureText(valueText).width, maxTextW)
  ctx.shadowBlur = 0

  if (unit) {
    ctx.font = `500 12px "HarmonyOS Sans SC","PingFang SC",system-ui,sans-serif`
    ctx.fillStyle = withAlpha(env.theme.text, 0.55)
    ctx.fillText(unit, padX + valueW + 6, valueY + finalSize * 0.22)
  }
  ctx.restore()

  // 趋势
  const trend = p.trend
  if (trend != null && Number.isFinite(Number(trend))) {
    const t = Number(trend)
    const up = t >= 0
    const good = p.compareUpIsGood === false ? !up : up
    const color = good ? '#3DDC97' : '#FF6B6B'
    const y = h - 20
    ctx.save()
    ctx.font = `600 11px "DIN Alternate",system-ui,sans-serif`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    // 箭头
    ctx.fillStyle = color
    ctx.beginPath()
    const ax = padX
    if (up) {
      ctx.moveTo(ax, y + 4)
      ctx.lineTo(ax + 4, y - 3)
      ctx.lineTo(ax + 8, y + 4)
    } else {
      ctx.moveTo(ax, y - 3)
      ctx.lineTo(ax + 4, y + 4)
      ctx.lineTo(ax + 8, y - 3)
    }
    ctx.closePath()
    ctx.fill()
    ctx.fillText(`${up ? '+' : ''}${t.toFixed(1)}%`, ax + 12, y)
    if (p.trendLabel) {
      ctx.font = `400 10px "HarmonyOS Sans SC",system-ui,sans-serif`
      ctx.fillStyle = withAlpha(env.theme.text, 0.42)
      ctx.fillText(String(p.trendLabel), ax + 12 + measureWidth(ctx, `${up ? '+' : ''}${t.toFixed(1)}%`, `600 11px "DIN Alternate",system-ui,sans-serif`) + 8, y)
    }
    ctx.restore()
  }
}

/* ------------------------------------------------------------------ *
 * 仪表盘
 * ------------------------------------------------------------------ */

export function drawGauge(ctx: CanvasRenderingContext2D, node: SceneNode, env: RenderEnv) {
  const { w, h } = node
  const p = node.props || {}
  drawPanelBackground(ctx, node, w, h)

  const frame = resolveFrame(node, env)
  let value = p.value ?? 0
  if (frame && frame.rows.length) {
    const key = p.valueField || frame.columns.find((c) => c.type === 'number')?.key
    const vals = frame.rows.map((r) => safeNum(r[key!])).filter((v) => Number.isFinite(v))
    if (vals.length) {
      const agg = p.aggregate || 'avg'
      if (agg === 'sum') value = vals.reduce((a, b) => a + b, 0)
      else if (agg === 'max') value = Math.max(...vals)
      else if (agg === 'min') value = Math.min(...vals)
      else if (agg === 'first') value = vals[0]
      else value = vals.reduce((a, b) => a + b, 0) / vals.length
    }
  }

  const min = p.min ?? 0
  const max = p.max ?? 100
  const ratio = clamp((safeNum(value) - min) / (max - min || 1), 0, 1)
  const intro = easeOutCubic(introProgress(node, env, 1100))
  const accent = p.accent || env.theme.primary

  const cx = w / 2
  const cy = h * 0.7
  const radius = Math.max(20, Math.min(w / 2 - 46, cy - 26))
  const startAngle = Math.PI * 0.75
  const sweep = Math.PI * 1.5

  // 轨道
  ctx.save()
  ctx.lineWidth = p.trackWidth ?? 10
  ctx.lineCap = 'butt'
  ctx.strokeStyle = 'rgba(130,175,220,0.12)'
  ctx.beginPath()
  ctx.arc(cx, cy, radius, startAngle, startAngle + sweep)
  ctx.stroke()

  // 分区色带
  const zones = p.zones?.length
    ? p.zones
    : [
        { to: 60, color: '#FF6B6B' },
        { to: 85, color: '#FFB454' },
        { to: 100, color: '#3DDC97' },
      ]
  let prev = min
  for (const z of zones) {
    const a0 = startAngle + sweep * clamp((prev - min) / (max - min || 1), 0, 1)
    const a1 = startAngle + sweep * clamp((z.to - min) / (max - min || 1), 0, 1)
    ctx.strokeStyle = withAlpha(z.color, 0.28)
    ctx.lineWidth = p.trackWidth ?? 10
    ctx.beginPath()
    ctx.arc(cx, cy, radius, a0, a1)
    ctx.stroke()
    prev = z.to
  }

  // 数值弧
  const currentColor =
    zones.find((z: any) => safeNum(value) <= z.to)?.color || zones[zones.length - 1]?.color || accent
  ctx.lineWidth = (p.trackWidth ?? 10) + 2
  ctx.strokeStyle = currentColor
  ctx.shadowColor = withAlpha(currentColor, 0.9)
  ctx.shadowBlur = 16
  ctx.beginPath()
  ctx.arc(cx, cy, radius, startAngle, startAngle + sweep * ratio * intro)
  ctx.stroke()
  ctx.restore()

  // 刻度
  const splits = p.splitNumber ?? 5
  ctx.save()
  ctx.font = `500 10px "DIN Alternate",system-ui,sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let i = 0; i <= splits; i++) {
    const a = startAngle + (sweep * i) / splits
    const inner = radius - (p.trackWidth ?? 10) / 2 - 4
    const outer = radius - (p.trackWidth ?? 10) / 2 - 9
    ctx.strokeStyle = 'rgba(140,180,220,0.35)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner)
    ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer)
    ctx.stroke()

    if (i % (p.labelStep ?? 1) === 0) {
      const lr = radius + 15
      const v = min + ((max - min) * i) / splits
      ctx.fillStyle = withAlpha(env.theme.text, 0.45)
      ctx.fillText(formatNumber(v, 0), cx + Math.cos(a) * lr, cy + Math.sin(a) * lr)
    }
  }
  ctx.restore()

  // 指针
  const needleAngle = startAngle + sweep * ratio * intro
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(needleAngle)
  ctx.beginPath()
  ctx.moveTo(-radius * 0.16, -3)
  ctx.lineTo(radius * 0.8, -1)
  ctx.lineTo(radius * 0.8, 1)
  ctx.lineTo(-radius * 0.16, 3)
  ctx.closePath()
  ctx.fillStyle = currentColor
  ctx.shadowColor = withAlpha(currentColor, 0.9)
  ctx.shadowBlur = 12
  ctx.fill()
  ctx.restore()
  ctx.beginPath()
  ctx.arc(cx, cy, 6, 0, Math.PI * 2)
  ctx.fillStyle = '#0B1B33'
  ctx.fill()
  ctx.strokeStyle = currentColor
  ctx.lineWidth = 2
  ctx.stroke()

  // 数值文本
  const valueY = cy - radius * 0.42
  drawGlowText(
    ctx,
    formatNumber(safeNum(value) * intro, p.decimals ?? 1),
    cx,
    valueY,
    {
      size: clamp(radius * 0.42, 18, 42),
      weight: 700,
      color: '#F2FBFF',
      glow: withAlpha(currentColor, 0.7),
      align: 'center',
    }
  )
  ctx.save()
  ctx.font = `500 10px "HarmonyOS Sans SC",system-ui,sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = withAlpha(env.theme.text, 0.45)
  ctx.fillText(
    `${p.label ? p.label + ' · ' : ''}${p.unit || ''}`.trim() || '综合评分',
    cx,
    valueY + clamp(radius * 0.24, 13, 22)
  )
  ctx.restore()
}

/* ------------------------------------------------------------------ *
 * 表格
 * ------------------------------------------------------------------ */

export function drawTable(ctx: CanvasRenderingContext2D, node: SceneNode, env: RenderEnv) {
  const { w, h } = node
  const p = node.props || {}
  drawPanelBackground(ctx, node, w, h)
  const frame = resolveFrame(node, env)
  if (!frame || !frame.rows.length) return drawEmptyState(ctx, w, h, env)

  const cols = (p.columns?.length ? p.columns : frame.columns.map((c) => ({ key: c.key, label: c.label, width: 0 }))) as {
    key: string
    label: string
    width?: number
    align?: 'left' | 'center' | 'right'
    format?: 'number' | 'percent' | 'time' | 'text'
    decimals?: number
  }[]

  const headerH = p.header === false ? 0 : p.headerHeight ?? 30
  const rowH = p.rowHeight ?? 32
  const maxRows = Math.max(1, Math.floor((h - headerH) / rowH))
  const rows = p.maxRows ? frame.rows.slice(0, p.maxRows) : frame.rows.slice(0, maxRows)

  const fixed = cols.reduce((a, c) => a + (c.width || 0), 0)
  const flexCount = cols.filter((c) => !c.width).length || 1
  const flexW = Math.max(20, (w - fixed - 24) / flexCount)
  const widths = cols.map((c) => c.width || flexW)
  const intro = easeOutCubic(introProgress(node, env, 700))

  ctx.save()
  ctx.globalAlpha *= intro
  const padX = 12

  if (headerH) {
    const hg = ctx.createLinearGradient(0, 0, 0, headerH)
    hg.addColorStop(0, 'rgba(61,139,255,0.20)')
    hg.addColorStop(1, 'rgba(61,139,255,0.04)')
    ctx.fillStyle = hg
    ctx.fillRect(0, 0, w, headerH)
    ctx.fillStyle = withAlpha(env.theme.primary, 0.7)
    ctx.fillRect(0, headerH - 1, w, 1)
  }

  ctx.font = `600 ${p.fontSize ?? 11}px "HarmonyOS Sans SC","PingFang SC",system-ui,sans-serif`
  ctx.textBaseline = 'middle'
  let x = padX
  for (let c = 0; c < cols.length; c++) {
    const col = cols[c]
    const align = col.align || (c === 0 ? 'left' : 'right')
    ctx.textAlign = align === 'center' ? 'center' : align === 'right' ? 'right' : 'left'
    const tx = align === 'center' ? x + widths[c] / 2 : align === 'right' ? x + widths[c] - 4 : x
    if (headerH) {
      ctx.fillStyle = withAlpha(env.theme.text, 0.55)
      ctx.fillText(truncate(ctx, String(col.label), widths[c] - 10, ctx.font), tx, headerH / 2)
    }
    x += widths[c]
  }

  for (let r = 0; r < rows.length; r++) {
    const y = headerH + r * rowH
    const row = rows[r]
    if (p.zebra !== false && r % 2 === 1) {
      ctx.fillStyle = 'rgba(120,175,225,0.055)'
      ctx.fillRect(0, y, w, rowH)
    }
    // hover / 高亮第一行
    if (p.highlightFirst && r === 0) {
      const g = ctx.createLinearGradient(0, 0, w, 0)
      g.addColorStop(0, withAlpha(env.theme.primary, 0.14))
      g.addColorStop(1, withAlpha(env.theme.primary, 0))
      ctx.fillStyle = g
      ctx.fillRect(0, y, w, rowH)
    }

    ctx.font = `500 ${p.fontSize ?? 11}px "HarmonyOS Sans SC","PingFang SC",system-ui,sans-serif`
    let cx = padX
    for (let c = 0; c < cols.length; c++) {
      const col = cols[c]
      const align = col.align || (c === 0 ? 'left' : 'right')
      const isNum = frame.columns.find((fc) => fc.key === col.key)?.type === 'number'
      ctx.textAlign = align === 'center' ? 'center' : align === 'right' ? 'right' : 'left'
      const tx = align === 'center' ? cx + widths[c] / 2 : align === 'right' ? cx + widths[c] - 4 : cx

      let text = ''
      const raw = row[col.key]
      if (col.format === 'number') text = formatNumber(raw, col.decimals ?? 0)
      else if (col.format === 'percent') {
        const n = safeNum(raw)
        text = `${n >= 0 ? '+' : ''}${n.toFixed(1)}%`
      } else if (col.format === 'time') text = formatTime(raw)
      else text = raw == null ? '-' : String(raw)

      if (col.format === 'percent') {
        const n = safeNum(raw)
        ctx.fillStyle = n >= 0 ? '#3DDC97' : '#FF6B6B'
      } else if (c === 0 && p.highlightFirst) {
        ctx.fillStyle = withAlpha(env.theme.text, 0.95)
      } else if (isNum) {
        ctx.fillStyle = withAlpha(env.theme.primary, 0.92)
      } else {
        ctx.fillStyle = withAlpha(env.theme.text, 0.68)
      }

      // 排名徽标
      if (c === 0 && p.rankBadge) {
        const badge = String(r + 1)
        ctx.beginPath()
        ctx.arc(cx + 7, y + rowH / 2, 8, 0, Math.PI * 2)
        ctx.fillStyle = r < 3 ? withAlpha(env.theme.primary, 0.85) : 'rgba(120,175,225,0.18)'
        ctx.fill()
        ctx.textAlign = 'center'
        ctx.fillStyle = r < 3 ? '#04121F' : withAlpha(env.theme.text, 0.7)
        ctx.font = `700 10px "DIN Alternate",system-ui,sans-serif`
        ctx.fillText(badge, cx + 7, y + rowH / 2)
        ctx.font = `500 ${p.fontSize ?? 11}px "HarmonyOS Sans SC","PingFang SC",system-ui,sans-serif`
        ctx.textAlign = align === 'center' ? 'center' : align === 'right' ? 'right' : 'left'
        ctx.fillStyle = withAlpha(env.theme.text, 0.95)
        ctx.fillText(truncate(ctx, text, widths[c] - 26, ctx.font), cx + 20, y + rowH / 2)
      } else {
        ctx.fillText(truncate(ctx, text, widths[c] - 10, ctx.font), tx, y + rowH / 2)
      }
      cx += widths[c]
    }
  }
  ctx.restore()
}

function formatTime(v: any): string {
  if (v == null) return '-'
  if (typeof v === 'number') {
    const d = new Date(v)
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
  }
  const s = String(v)
  const m = s.match(/T(\d{2}:\d{2}:\d{2})/) || s.match(/(\d{2}:\d{2}:\d{2})/)
  if (m) return m[1]
  const d = new Date(s)
  if (!Number.isNaN(d.getTime())) return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
  return s
}

const pad = (n: number) => String(n).padStart(2, '0')

/* ------------------------------------------------------------------ *
 * 进度条列表
 * ------------------------------------------------------------------ */

export function drawProgress(ctx: CanvasRenderingContext2D, node: SceneNode, env: RenderEnv) {
  const { w, h } = node
  const p = node.props || {}
  drawPanelBackground(ctx, node, w, h)
  const frame = resolveFrame(node, env)

  let items: { label: string; value: number; max: number }[] = []
  if (frame && frame.rows.length) {
    const labelKey = p.labelField || frame.columns.find((c) => c.type === 'string')?.key || frame.columns[0]?.key
    const valueKey = p.valueField || frame.columns.filter((c) => c.type === 'number')[0]?.key
    const maxKey = p.maxField
    items = frame.rows.map((r) => ({
      label: String(r[labelKey] ?? ''),
      value: safeNum(r[valueKey!]),
      max: maxKey ? safeNum(r[maxKey]) : p.max ?? 100,
    }))
  } else if (Array.isArray(p.items)) {
    items = p.items.map((it: any) => ({ label: String(it.label ?? ''), value: safeNum(it.value), max: safeNum(it.max, 100) }))
  }
  if (!items.length) return drawEmptyState(ctx, w, h, env)

  const intro = easeOutCubic(introProgress(node, env, 900))
  const colors = p.colors?.length ? p.colors : [env.theme.primary, env.theme.accent, '#9C6DFF']
  const barH = p.barHeight ?? 8
  const rowH = Math.min(p.gap ?? 34, h / items.length)
  const padX = p.padding ?? 12
  const top = p.offsetTop ?? 6

  ctx.save()
  items.forEach((it, i) => {
    const y = top + rowH * i
    if (y + rowH > h + 2) return
    const color = colors[i % colors.length]
    const ratio = clamp(it.value / (it.max || 100), 0, 1)

    // 标签
    ctx.font = `500 11px "HarmonyOS Sans SC","PingFang SC",system-ui,sans-serif`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = withAlpha(env.theme.text, 0.78)
    const pct = `${(ratio * 100).toFixed(p.showPercentDecimals ?? 0)}%`
    ctx.font = `600 11px "DIN Alternate",system-ui,sans-serif`
    const pctW = measureWidth(ctx, pct, ctx.font)
    ctx.font = `500 11px "HarmonyOS Sans SC","PingFang SC",system-ui,sans-serif`
    const labelMax = w - padX * 2 - (p.showPercent !== false ? pctW + 12 : 0) - (p.showCount ? 76 : 0)
    ctx.fillText(truncate(ctx, it.label, Math.max(30, labelMax), ctx.font), padX, y + 7)

    if (p.showCount) {
      ctx.textAlign = 'right'
      ctx.font = `400 10px "DIN Alternate",system-ui,sans-serif`
      ctx.fillStyle = withAlpha(env.theme.text, 0.42)
      ctx.fillText(`${formatNumber(it.value, 0)} / ${formatNumber(it.max, 0)}`, w - padX - pctW - 10, y + 7)
    }
    if (p.showPercent !== false) {
      ctx.textAlign = 'right'
      ctx.font = `600 11px "DIN Alternate",system-ui,sans-serif`
      ctx.fillStyle = color
      ctx.fillText(pct, w - padX, y + 7)
    }

    // 轨道
    const barY = y + 17
    ctx.fillStyle = 'rgba(120,175,225,0.12)'
    roundRect(ctx, padX, barY, w - padX * 2, barH, barH / 2)
    ctx.fill()

    // 填充
    const fw = Math.max(2, (w - padX * 2) * ratio * intro)
    const g = ctx.createLinearGradient(padX, 0, padX + fw, 0)
    g.addColorStop(0, withAlpha(color, 0.35))
    g.addColorStop(0.6, withAlpha(color, 0.9))
    g.addColorStop(1, color)
    ctx.fillStyle = g
    ctx.shadowColor = withAlpha(color, 0.65)
    ctx.shadowBlur = 8
    roundRect(ctx, padX, barY, fw, barH, barH / 2)
    ctx.fill()
    ctx.shadowBlur = 0

    // 端点高亮
    ctx.beginPath()
    ctx.arc(padX + fw, barY + barH / 2, barH * 0.62, 0, Math.PI * 2)
    ctx.fillStyle = withAlpha(color, 0.9)
    ctx.fill()
  })
  ctx.restore()
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.lineTo(x + w - rr, y)
  ctx.arcTo(x + w, y, x + w, y + rr, rr)
  ctx.lineTo(x + w, y + h - rr)
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr)
  ctx.lineTo(x + rr, y + h)
  ctx.arcTo(x, y + h, x, y + h - rr, rr)
  ctx.lineTo(x, y + rr)
  ctx.arcTo(x, y, x + rr, y, rr)
  ctx.closePath()
}

/* ------------------------------------------------------------------ *
 * 滚动列表
 * ------------------------------------------------------------------ */

export function drawTicker(ctx: CanvasRenderingContext2D, node: SceneNode, env: RenderEnv) {
  const { w, h } = node
  const p = node.props || {}
  drawPanelBackground(ctx, node, w, h)
  const frame = resolveFrame(node, env)
  if (!frame || !frame.rows.length) return drawEmptyState(ctx, w, h, env)

  const cols = (p.columns?.length ? p.columns : frame.columns.map((c) => ({ key: c.key, label: c.label, width: 0 }))) as {
    key: string
    label: string
    width?: number
    format?: string
  }[]
  const rowH = p.rowHeight ?? 34
  const headerH = p.header ? 26 : 0
  const viewH = h - headerH

  const fixed = cols.reduce((a, c) => a + (c.width || 0), 0)
  const flexCount = cols.filter((c) => !c.width).length || 1
  const flexW = Math.max(20, (w - fixed - 24) / flexCount)
  const widths = cols.map((c) => c.width || flexW)

  ctx.save()
  if (headerH) {
    ctx.fillStyle = 'rgba(61,139,255,0.12)'
    ctx.fillRect(0, 0, w, headerH)
    ctx.font = `600 10px "HarmonyOS Sans SC",system-ui,sans-serif`
    ctx.fillStyle = withAlpha(env.theme.text, 0.45)
    ctx.textBaseline = 'middle'
    let x = 12
    for (let c = 0; c < cols.length; c++) {
      ctx.textAlign = c === 0 ? 'left' : 'left'
      ctx.fillText(truncate(ctx, String(cols[c].label), widths[c] - 8, ctx.font), x, headerH / 2)
      x += widths[c]
    }
  }

  // 裁剪滚动区
  ctx.beginPath()
  ctx.rect(0, headerH, w, viewH)
  ctx.clip()

  const totalH = frame.rows.length * rowH
  const speed = p.speed ?? 24
  const offset = totalH > viewH ? ((env.t / 1000) * speed) % totalH : 0

  const drawRows = (baseY: number) => {
    frame.rows.forEach((row, i) => {
      const y = baseY + i * rowH
      if (y > h + rowH || y + rowH < headerH) return
      if (p.zebra !== false && i % 2 === 1) {
        ctx.fillStyle = 'rgba(120,175,225,0.05)'
        ctx.fillRect(0, y, w, rowH)
      }
      ctx.font = `500 11px "HarmonyOS Sans SC","PingFang SC",system-ui,sans-serif`
      ctx.textBaseline = 'middle'
      let x = 12
      for (let c = 0; c < cols.length; c++) {
        const col = cols[c]
        const raw = row[col.key]
        const text = col.format === 'time' ? formatTime(raw) : raw == null ? '-' : String(raw)
        const cellY = y + rowH / 2
        if (c === 0 && p.levelColors) {
          const color = levelColor(text, p.levelColors, env.theme)
          const bw = Math.min(widths[c] - 8, measureWidth(ctx, text, ctx.font) + 12)
          ctx.fillStyle = withAlpha(color, 0.16)
          roundRect(ctx, x - 2, cellY - 8, bw + 4, 16, 3)
          ctx.fill()
          ctx.fillStyle = color
          ctx.textAlign = 'left'
          ctx.fillText(truncate(ctx, text, bw, ctx.font), x + 4, cellY)
        } else {
          ctx.fillStyle = withAlpha(env.theme.text, c === 0 ? 0.85 : 0.6)
          ctx.textAlign = 'left'
          ctx.fillText(truncate(ctx, text, widths[c] - 10, ctx.font), x, cellY)
        }
        x += widths[c]
      }
    })
  }

  drawRows(headerH - offset)
  if (totalH > viewH) drawRows(headerH - offset + totalH)
  ctx.restore()
}

/* ------------------------------------------------------------------ *
 * 时钟
 * ------------------------------------------------------------------ */

export function drawClock(ctx: CanvasRenderingContext2D, node: SceneNode, env: RenderEnv) {
  const { w, h } = node
  const p = node.props || {}
  drawPanelBackground(ctx, node, w, h)
  const accent = p.accent || env.theme.primary
  const now = new Date(env.now)
  const align = p.align === 'right' ? 'right' : p.align === 'center' ? 'center' : 'left'
  const x = align === 'right' ? w : align === 'center' ? w / 2 : 0
  const fs = p.fontSize ?? 26
  const showDate = p.showDate !== false && h >= 44

  const timeText = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`
  const colonOn = now.getSeconds() % 2 === 0
  const display = p.blink === false ? timeText : timeText.replace(/:/g, colonOn ? ':' : ' ')

  ctx.save()
  ctx.textAlign = align
  ctx.textBaseline = 'middle'
  ctx.font = `700 ${fs}px "DIN Alternate","SF Mono",ui-monospace,system-ui,sans-serif`
  ctx.letterSpacing = '1px'
  ctx.shadowColor = withAlpha(accent, 0.85)
  ctx.shadowBlur = 14
  ctx.fillStyle = '#EAF9FF'
  const timeY = showDate ? h * 0.38 : h / 2
  ctx.fillText(display, x, timeY)
  ctx.shadowBlur = 0

  if (showDate) {
    const dateText = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
    const week = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][now.getDay()]
    ctx.font = `500 11px "HarmonyOS Sans SC",system-ui,sans-serif`
    ctx.fillStyle = withAlpha(env.theme.text, 0.55)
    ctx.letterSpacing = '0px'
    ctx.fillText(p.showWeek !== false ? `${dateText} ${week}` : dateText, x, h * 0.76)
  }
  ctx.restore()
}
