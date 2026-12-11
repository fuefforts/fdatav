import type { SceneNode } from '../../types'
import type { RenderEnv } from '../env'
import { resolveFrame } from '../env'
import { withAlpha } from '../paint'
import { formatNumber, measureWidth, truncate } from '../text'
import { clamp, easeOutCubic } from '../geometry'
import {
  barGradient,
  drawEmptyState,
  drawLegend,
  drawPanelBackground,
  drawXLabels,
  drawYAxis,
  introProgress,
  niceTicks,
  safeNum,
} from './shared'

const DEFAULT_COLORS = ['#33E1ED', '#3D8BFF', '#9C6DFF', '#FFB454', '#3DDC97', '#FF6B6B']

function paletteOf(node: SceneNode, env: RenderEnv, n: number): string[] {
  const base = node.props?.colors?.length ? node.props.colors : [env.theme.primary, env.theme.accent, '#9C6DFF', '#3D8BFF', '#3DDC97', '#FF6B6B']
  const out: string[] = []
  for (let i = 0; i < n; i++) out.push(base[i % base.length] || DEFAULT_COLORS[i % DEFAULT_COLORS.length])
  return out
}

function numericColumns(frame: ReturnType<typeof resolveFrame>): string[] {
  if (!frame) return []
  return frame.columns.filter((c) => c.type === 'number').map((c) => c.key)
}

/* ------------------------------------------------------------------ *
 * 柱状图
 * ------------------------------------------------------------------ */

export function drawBarChart(ctx: CanvasRenderingContext2D, node: SceneNode, env: RenderEnv) {
  const { w, h } = node
  const p = node.props || {}
  drawPanelBackground(ctx, node, w, h)
  const frame = resolveFrame(node, env)
  if (!frame || !frame.rows.length) return drawEmptyState(ctx, w, h, env)

  const catKey = p.categoryField || frame.columns.find((c) => c.type === 'string')?.key || frame.columns[0]?.key
  const valueKeys = (p.valueFields?.length ? p.valueFields : numericColumns(frame).slice(0, 1)) as string[]
  if (!catKey || !valueKeys.length) return drawEmptyState(ctx, w, h, env)

  const rows = frame.rows.slice(0, p.maxRows ?? 24)
  const cats = rows.map((r) => String(r[catKey] ?? ''))
  const colors = paletteOf(node, env, valueKeys.length)
  const horizontal = p.direction === 'horizontal'
  const intro = introProgress(node, env, 900)

  const allVals = rows.flatMap((r) => valueKeys.map((k) => safeNum(r[k])))
  let maxV = Math.max(...allVals, 1)
  let minV = Math.min(...allVals, 0)
  if (p.yMax != null) maxV = p.yMax
  if (p.yMin != null) minV = p.yMin
  maxV = maxV * 1.12
  const ticks = niceTicks(Math.min(0, minV), maxV, 4)
  const range = { min: ticks[0], max: ticks[ticks.length - 1] }

  const showAxis = p.showAxis !== false
  const labelW = showAxis ? (horizontal ? 64 : 40) : 8
  const bottomH = showAxis ? 24 : 8
  const plot = {
    x: labelW,
    y: p.showLegend ? 20 : 8,
    w: Math.max(4, w - labelW - 10),
    h: Math.max(4, h - (p.showLegend ? 20 : 8) - bottomH),
  }

  if (showAxis && p.showGrid !== false) {
    drawYAxis(ctx, ticks, range, plot, {
      color: withAlpha(env.theme.primary, 0.14),
      labelColor: withAlpha(env.theme.text, 0.55),
      fontSize: 10,
      dashed: true,
    })
  }
  if (showAxis && !horizontal) {
    drawXLabels(ctx, cats, { x: plot.x, y: plot.y + plot.h + 3, w: plot.w, h: 18 }, {
      color: withAlpha(env.theme.text, 0.55),
      fontSize: 10,
    })
  }

  ctx.save()
  if (horizontal) drawHorizontalBars(ctx, node, env, rows, cats, valueKeys, colors, plot, range, intro)
  else drawVerticalBars(ctx, node, env, rows, cats, valueKeys, colors, plot, range, intro)
  ctx.restore()

  if (p.showLegend && valueKeys.length > 1) {
    drawLegend(
      ctx,
      valueKeys.map((k, i) => ({ name: p.seriesNames?.[i] || k, color: colors[i] })),
      { x: plot.x, y: 0, w: plot.w, h: 18 },
      { size: 10, color: withAlpha(env.theme.text, 0.65) }
    )
  }
}

function drawVerticalBars(
  ctx: CanvasRenderingContext2D,
  node: SceneNode,
  env: RenderEnv,
  rows: Record<string, any>[],
  cats: string[],
  keys: string[],
  colors: string[],
  plot: { x: number; y: number; w: number; h: number },
  range: { min: number; max: number },
  intro: number
) {
  const p = node.props || {}
  const span = range.max - range.min || 1
  const slot = plot.w / Math.max(rows.length, 1)
  const ratio = clamp(p.barWidthRatio ?? 0.55, 0.1, 1)
  const groupW = slot * ratio
  const barW = Math.max(2, groupW / keys.length - (keys.length > 1 ? 2 : 0))
  const baseline = plot.y + plot.h

  for (let i = 0; i < rows.length; i++) {
    const cx = plot.x + slot * (i + 0.5)
    const groupLeft = cx - groupW / 2
    for (let s = 0; s < keys.length; s++) {
      const v = safeNum(rows[i][keys[s]])
      const ratioV = clamp((v - range.min) / span, 0, 1)
      const full = ratioV * plot.h
      const bh = Math.max(1, full * easeOutCubic(clamp(intro, 0, 1)))
      const x = groupLeft + s * (barW + 2)
      const y = baseline - bh
      const color = colors[s]

      // 顶部高光 + 渐变柱体
      ctx.save()
      if (p.gradient !== false) {
        ctx.fillStyle = barGradient(ctx, x, y, barW, bh, color)
      } else {
        ctx.fillStyle = color
      }
      roundTopRect(ctx, x, y, barW, bh, Math.min(3, barW / 2))
      ctx.fill()
      // 顶帽
      ctx.fillStyle = withAlpha(color, 0.95)
      ctx.fillRect(x, y, barW, 2)
      ctx.restore()

      if (p.showValues) {
        ctx.save()
        ctx.font = `600 10px "DIN Alternate",system-ui,sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'bottom'
        ctx.fillStyle = withAlpha(color, 0.95)
        const label = p.unit ? `${formatNumber(v, p.decimals ?? 0)}${p.unit}` : formatNumber(v, p.decimals ?? 0)
        ctx.fillText(truncate(ctx, label, slot - 2, ctx.font), cx, y - 3)
        ctx.restore()
      }
    }
  }
}

function drawHorizontalBars(
  ctx: CanvasRenderingContext2D,
  node: SceneNode,
  env: RenderEnv,
  rows: Record<string, any>[],
  cats: string[],
  keys: string[],
  colors: string[],
  plot: { x: number; y: number; w: number; h: number },
  range: { min: number; max: number },
  intro: number
) {
  const p = node.props || {}
  const span = range.max - range.min || 1
  const rowH = plot.h / Math.max(rows.length, 1)
  const barH = Math.max(3, Math.min(rowH * 0.52, (p.barHeight ?? 12)))

  for (let i = 0; i < rows.length; i++) {
    const y = plot.y + rowH * i + (rowH - barH) / 2
    const label = truncate(ctx, cats[i], plot.x - 12, `500 11px "HarmonyOS Sans SC",system-ui,sans-serif`)
    ctx.save()
    ctx.font = `500 11px "HarmonyOS Sans SC",system-ui,sans-serif`
    ctx.textAlign = 'right'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = withAlpha(env.theme.text, 0.7)
    ctx.fillText(label, plot.x - 8, y + barH / 2)
    ctx.restore()

    const v = safeNum(rows[i][keys[0]])
    const ratioV = clamp((v - range.min) / span, 0, 1)
    const fullW = ratioV * plot.w * easeOutCubic(intro)
    const color = colors[0]
    ctx.save()
    ctx.fillStyle = withAlpha(color, 0.08)
    ctx.fillRect(plot.x, y, plot.w, barH)
    ctx.fillStyle = barGradient(ctx, plot.x, y, Math.max(fullW, 1), barH, color, true)
    roundRightRect(ctx, plot.x, y, Math.max(fullW, 1), barH, barH / 2)
    ctx.fill()
    ctx.fillStyle = withAlpha(color, 0.9)
    ctx.fillRect(plot.x + Math.max(fullW, 1) - 2, y, 2, barH)
    ctx.restore()

    if (p.showValues) {
      ctx.save()
      ctx.font = `600 10px "DIN Alternate",system-ui,sans-serif`
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = withAlpha(env.theme.text, 0.85)
      ctx.fillText(formatNumber(v, p.decimals ?? 0), plot.x + fullW + 6, y + barH / 2)
      ctx.restore()
    }
  }
}

/* ------------------------------------------------------------------ *
 * 折线 / 面积图
 * ------------------------------------------------------------------ */

export function drawLineChart(ctx: CanvasRenderingContext2D, node: SceneNode, env: RenderEnv) {
  const { w, h } = node
  const p = node.props || {}
  drawPanelBackground(ctx, node, w, h)
  const frame = resolveFrame(node, env)
  if (!frame || !frame.rows.length) return drawEmptyState(ctx, w, h, env)

  const xKey = p.xField || frame.columns.find((c) => c.type === 'string')?.key || frame.columns[0]?.key
  const valueKeys = (p.valueFields?.length ? p.valueFields : numericColumns(frame).slice(0, 2)) as string[]
  if (!valueKeys.length) return drawEmptyState(ctx, w, h, env)

  const rows = frame.rows.slice(0, p.maxRows ?? 120)
  const labels = rows.map((r) => String(r[xKey] ?? ''))
  const colors = paletteOf(node, env, valueKeys.length)
  const intro = introProgress(node, env, 1000)
  const showAxis = p.showAxis !== false
  const legendH = p.showLegend && valueKeys.length ? 18 : 0
  const plot = {
    x: showAxis ? 46 : 8,
    y: legendH + 6,
    w: Math.max(4, w - (showAxis ? 46 : 8) - 14),
    h: Math.max(4, h - legendH - 6 - (showAxis ? 22 : 6)),
  }

  const series = valueKeys.map((k) => rows.map((r) => safeNum(r[k])))
  const flat = series.flat()
  let dataMin = Math.min(...flat)
  let dataMax = Math.max(...flat)
  if (p.yMin != null) dataMin = p.yMin
  if (p.yMax != null) dataMax = p.yMax
  const padSpan = (dataMax - dataMin) * 0.16 || Math.abs(dataMax * 0.16) || 1
  const lo = p.yMin != null ? p.yMin : dataMin >= 0 ? Math.max(0, dataMin - padSpan) : dataMin - padSpan
  const hi = p.yMax != null ? p.yMax : dataMax + padSpan
  const ticks = niceTicks(lo, hi, 4)
  const range = { min: ticks[0], max: ticks[ticks.length - 1] }
  const span = range.max - range.min || 1

  if (showAxis) {
    if (p.showGrid !== false) {
      drawYAxis(ctx, ticks, range, plot, {
        color: withAlpha(env.theme.primary, 0.13),
        labelColor: withAlpha(env.theme.text, 0.5),
        fontSize: 10,
        dashed: true,
      })
    }
    drawXLabels(ctx, labels, { x: plot.x, y: plot.y + plot.h + 2, w: plot.w, h: 18 }, {
      color: withAlpha(env.theme.text, 0.5),
      fontSize: 10,
      step: p.xStep || undefined,
    })
  }

  const n = rows.length
  const xAt = (i: number) => plot.x + (n <= 1 ? plot.w / 2 : (plot.w * i) / (n - 1))
  const yAt = (v: number) => plot.y + plot.h - ((v - range.min) / span) * plot.h
  const smooth = p.smooth !== false

  ctx.save()
  // 入场揭示
  ctx.beginPath()
  ctx.rect(plot.x - 2, plot.y - 6, (plot.w + 4) * easeOutCubic(intro), plot.h + 12)
  ctx.clip()

  for (let s = 0; s < valueKeys.length; s++) {
    const color = colors[s]
    const pts = series[s].map((v, i) => ({ x: xAt(i), y: yAt(v) }))
    if (!pts.length) continue

    if (p.area !== false) {
      ctx.beginPath()
      ctx.moveTo(pts[0].x, pts[0].y)
      tracePath(ctx, pts, smooth)
      ctx.lineTo(pts[pts.length - 1].x, plot.y + plot.h)
      ctx.lineTo(pts[0].x, plot.y + plot.h)
      ctx.closePath()
      const ag = ctx.createLinearGradient(0, plot.y, 0, plot.y + plot.h)
      ag.addColorStop(0, withAlpha(color, s === 0 ? 0.34 : 0.2))
      ag.addColorStop(0.7, withAlpha(color, 0.04))
      ag.addColorStop(1, withAlpha(color, 0))
      ctx.fillStyle = ag
      ctx.fill()
    }

    ctx.beginPath()
    ctx.moveTo(pts[0].x, pts[0].y)
    tracePath(ctx, pts, smooth)
    ctx.strokeStyle = color
    ctx.lineWidth = s === 0 ? 2 : 1.6
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.shadowColor = withAlpha(color, 0.75)
    ctx.shadowBlur = 10
    if (p.dashLines?.[s]?.length) ctx.setLineDash(p.dashLines[s])
    ctx.stroke()
    ctx.setLineDash([])
    ctx.shadowBlur = 0

    if (p.showDots !== false && n <= 40) {
      for (const pt of pts) {
        ctx.beginPath()
        ctx.arc(pt.x, pt.y, 2.6, 0, Math.PI * 2)
        ctx.fillStyle = '#0A1830'
        ctx.fill()
        ctx.strokeStyle = color
        ctx.lineWidth = 1.6
        ctx.stroke()
      }
    }

    // 末端呼吸点
    if (s === 0 && pts.length) {
      const last = pts[pts.length - 1]
      const pulse = 1 + 0.45 * Math.sin(env.t / 320)
      ctx.beginPath()
      ctx.arc(last.x, last.y, 6.5 * pulse, 0, Math.PI * 2)
      ctx.fillStyle = withAlpha(color, 0.18)
      ctx.fill()
      ctx.beginPath()
      ctx.arc(last.x, last.y, 3, 0, Math.PI * 2)
      ctx.fillStyle = color
      ctx.fill()
    }
  }
  ctx.restore()

  if (legendH) {
    drawLegend(
      ctx,
      valueKeys.map((k, i) => ({ name: p.seriesNames?.[i] || k, color: colors[i] })),
      { x: plot.x, y: 0, w: plot.w, h: legendH },
      { size: 10, color: withAlpha(env.theme.text, 0.62) }
    )
  }
}

function tracePath(
  ctx: CanvasRenderingContext2D,
  pts: { x: number; y: number }[],
  smooth: boolean
): void {
  if (pts.length < 2) return
  if (!smooth) {
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y)
    return
  }
  // Catmull-Rom → 三次贝塞尔
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i]
    const p1 = pts[i]
    const p2 = pts[i + 1]
    const p3 = pts[i + 2] || p2
    const t = (p2.y - p0.y) * 0.0 + 1 / 6
    const c1x = p1.x + (p2.x - p0.x) * t
    const c1y = p1.y + (p2.y - p0.y) * t
    const c2x = p2.x - (p3.x - p1.x) * t
    const c2y = p2.y - (p3.y - p1.y) * t
    ctx.bezierCurveTo(c1x, c1y, c2x, c2y, p2.x, p2.y)
  }
}

/* ------------------------------------------------------------------ *
 * 饼图 / 环形图
 * ------------------------------------------------------------------ */

export function drawPieChart(ctx: CanvasRenderingContext2D, node: SceneNode, env: RenderEnv) {
  const { w, h } = node
  const p = node.props || {}
  drawPanelBackground(ctx, node, w, h)
  const frame = resolveFrame(node, env)
  if (!frame || !frame.rows.length) return drawEmptyState(ctx, w, h, env)

  const catKey = p.categoryField || frame.columns.find((c) => c.type === 'string')?.key || frame.columns[0]?.key
  const valKey = p.valueField || numericColumns(frame)[0]
  if (!catKey || !valKey) return drawEmptyState(ctx, w, h, env)

  const rows = frame.rows.slice(0, p.maxSlices ?? 8)
  const items = rows.map((r) => ({
    name: String(r[catKey] ?? ''),
    value: Math.max(0, safeNum(r[valKey])),
  }))
  const total = items.reduce((a, b) => a + b.value, 0) || 1
  const colors = paletteOf(node, env, items.length)
  const intro = easeOutCubic(introProgress(node, env, 1100))

  const showLegend = p.showLegend !== false
  const legendW = showLegend ? Math.min(w * 0.46, 210) : 0
  const size = Math.min(w - legendW - 16, h - 16)
  const cx = 8 + size / 2
  const cy = h / 2
  const outer = size / 2
  const innerRatio = clamp(p.innerRadius ?? 0.6, 0, 0.95)
  const inner = outer * innerRatio

  // 中心文字
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `700 ${Math.round(Math.min(outer * 0.3, 30))}px "DIN Alternate",system-ui,sans-serif`
  ctx.fillStyle = '#EAF6FF'
  ctx.shadowColor = withAlpha(env.theme.primary, 0.6)
  ctx.shadowBlur = 12
  ctx.fillText(p.centerValue ?? formatNumber(total, 0), cx, cy - (innerRatio > 0.3 ? 6 : 0))
  ctx.shadowBlur = 0
  ctx.font = `500 ${Math.round(Math.min(outer * 0.14, 12))}px "HarmonyOS Sans SC",system-ui,sans-serif`
  ctx.fillStyle = withAlpha(env.theme.text, 0.55)
  ctx.fillText(p.centerLabel ?? (p.unit ? `总计 / ${p.unit}` : '总计'), cx, cy + Math.min(outer * 0.22, 16))
  ctx.restore()

  let start = -Math.PI / 2
  const gap = items.length > 1 ? (p.gapAngle ?? 2) * (Math.PI / 180) : 0
  for (let i = 0; i < items.length; i++) {
    const angle = (items[i].value / total) * Math.PI * 2 * intro
    const end = start + angle
    ctx.beginPath()
    ctx.arc(cx, cy, outer, start + gap / 2, end - gap / 2)
    ctx.arc(cx, cy, Math.max(inner, 0), end - gap / 2, start + gap / 2, true)
    ctx.closePath()
    ctx.fillStyle = colors[i]
    ctx.save()
    ctx.shadowColor = withAlpha(colors[i], 0.55)
    ctx.shadowBlur = 14
    ctx.fill()
    ctx.restore()
    // 内侧高光
    ctx.strokeStyle = withAlpha('#ffffff', 0.16)
    ctx.lineWidth = 1
    ctx.stroke()
    start = end
  }

  if (!showLegend) return

  // 图例
  const lx = 8 + size + 14
  const rowH = Math.min(26, (h - 12) / Math.max(items.length, 1))
  const startY = cy - (rowH * items.length) / 2
  ctx.save()
  ctx.font = `500 11px "HarmonyOS Sans SC",system-ui,sans-serif`
  ctx.textBaseline = 'middle'
  items.forEach((it, i) => {
    const y = startY + rowH * i + rowH / 2
    ctx.fillStyle = colors[i]
    ctx.fillRect(lx, y - 4, 3, 8)
    ctx.fillStyle = withAlpha(env.theme.text, 0.78)
    const pct = ((it.value / total) * 100).toFixed(1)
    const valueStr = p.valueLabel === false ? '' : `${formatNumber(it.value, 0)}`
    const nameMax = legendW - 46 - measureWidth(ctx, `${pct}%`, ctx.font)
    ctx.fillText(truncate(ctx, it.name, Math.max(24, nameMax), ctx.font), lx + 9, y)
    ctx.textAlign = 'right'
    ctx.fillStyle = colors[i]
    ctx.fillText(`${pct}%`, lx + legendW - 4, y)
    if (valueStr && legendW > 150) {
      ctx.fillStyle = withAlpha(env.theme.text, 0.45)
      ctx.fillText(valueStr, lx + legendW - 4 - measureWidth(ctx, `${pct}%`, ctx.font) - 8, y)
    }
    ctx.textAlign = 'left'
  })
  ctx.restore()
}

/* ------------------------------------------------------------------ *
 * 雷达图
 * ------------------------------------------------------------------ */

export function drawRadarChart(ctx: CanvasRenderingContext2D, node: SceneNode, env: RenderEnv) {
  const { w, h } = node
  const p = node.props || {}
  drawPanelBackground(ctx, node, w, h)
  const frame = resolveFrame(node, env)
  if (!frame || !frame.rows.length) return drawEmptyState(ctx, w, h, env)

  const catKey = p.categoryField || frame.columns.find((c) => c.type === 'string')?.key || frame.columns[0]?.key
  const valueKeys = (p.valueFields?.length ? p.valueFields : numericColumns(frame).slice(0, 1)) as string[]
  const rows = frame.rows.slice(0, p.maxAxes ?? 8)
  if (!catKey || !valueKeys.length || rows.length < 3) return drawEmptyState(ctx, w, h, env)

  const colors = paletteOf(node, env, valueKeys.length)
  const intro = easeOutCubic(introProgress(node, env, 900))
  const legendH = valueKeys.length > 1 && p.showLegend !== false ? 18 : 0
  const cx = w / 2
  const cy = legendH + (h - legendH) / 2
  const radius = Math.max(10, Math.min(w / 2, (h - legendH) / 2) - 34)
  const axes = rows.map((r) => String(r[catKey] ?? ''))
  const n = axes.length
  const angleAt = (i: number) => -Math.PI / 2 + (Math.PI * 2 * i) / n

  let maxV = Math.max(...rows.flatMap((r) => valueKeys.map((k) => safeNum(r[k]))), 1)
  if (p.max != null) maxV = p.max

  // 网格
  ctx.save()
  ctx.strokeStyle = withAlpha(env.theme.primary, 0.16)
  ctx.lineWidth = 1
  for (let ring = 1; ring <= 4; ring++) {
    const r = (radius * ring) / 4
    ctx.beginPath()
    for (let i = 0; i <= n; i++) {
      const a = angleAt(i % n)
      const x = cx + Math.cos(a) * r
      const y = cy + Math.sin(a) * r
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)
    }
    ctx.stroke()
  }
  for (let i = 0; i < n; i++) {
    const a = angleAt(i)
    ctx.beginPath()
    ctx.moveTo(cx, cy)
    ctx.lineTo(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius)
    ctx.stroke()
  }
  // 轴标签
  ctx.font = `500 10px "HarmonyOS Sans SC",system-ui,sans-serif`
  ctx.fillStyle = withAlpha(env.theme.text, 0.62)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let i = 0; i < n; i++) {
    const a = angleAt(i)
    const lx = cx + Math.cos(a) * (radius + 18)
    const ly = cy + Math.sin(a) * (radius + 14)
    ctx.fillText(truncate(ctx, axes[i], 62, ctx.font), lx, ly)
  }
  ctx.restore()

  // 数据多边形
  for (let s = 0; s < valueKeys.length; s++) {
    const color = colors[s]
    const pts = rows.map((r, i) => {
      const v = clamp(safeNum(r[valueKeys[s]]) / maxV, 0, 1) * intro
      const a = angleAt(i)
      return { x: cx + Math.cos(a) * radius * v, y: cy + Math.sin(a) * radius * v }
    })
    ctx.beginPath()
    pts.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)))
    ctx.closePath()
    ctx.fillStyle = withAlpha(color, 0.18)
    ctx.fill()
    ctx.strokeStyle = color
    ctx.lineWidth = 1.8
    ctx.shadowColor = withAlpha(color, 0.6)
    ctx.shadowBlur = 10
    ctx.stroke()
    ctx.shadowBlur = 0
    for (const pt of pts) {
      ctx.beginPath()
      ctx.arc(pt.x, pt.y, 2.4, 0, Math.PI * 2)
      ctx.fillStyle = color
      ctx.fill()
    }
  }

  if (legendH) {
    drawLegend(
      ctx,
      valueKeys.map((k, i) => ({ name: p.seriesNames?.[i] || k, color: colors[i] })),
      { x: 8, y: 0, w: w - 16, h: legendH },
      { size: 10, color: withAlpha(env.theme.text, 0.62) }
    )
  }
}

/* ------------------------------------------------------------------ *
 * 圆角路径工具
 * ------------------------------------------------------------------ */

function roundTopRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h)
  ctx.beginPath()
  ctx.moveTo(x, y + h)
  ctx.lineTo(x, y + rr)
  ctx.quadraticCurveTo(x, y, x + rr, y)
  ctx.lineTo(x + w - rr, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr)
  ctx.lineTo(x + w, y + h)
  ctx.closePath()
}

function roundRightRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, h / 2, w)
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(x + w - rr, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr)
  ctx.lineTo(x + w, y + h - rr)
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h)
  ctx.lineTo(x, y + h)
  ctx.closePath()
}
