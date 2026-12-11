import type { SceneNode, DataFrame } from '../../types'
import type { RenderEnv } from '../env'
import { applyShadow, clearShadow, paintToStyle, roundRectPath, withAlpha } from '../paint'
import { drawText, formatNumber, measureWidth, truncate } from '../text'
import { clamp, easeOutCubic, round } from '../geometry'

/** 组件底板:有填充/边框才绘制,便于图表单独放置或嵌入面板 */
export function drawPanelBackground(ctx: CanvasRenderingContext2D, node: SceneNode, w: number, h: number): void {
  const { style } = node
  const hasFill = style.fill && style.fill.type !== 'none'
  const hasStroke = style.stroke && style.stroke.type !== 'none' && style.strokeWidth > 0
  if (!hasFill && !hasStroke) return
  roundRectPath(ctx, 0, 0, w, h, style.radius)
  if (hasFill) {
    ctx.save()
    applyShadow(ctx, style)
    ctx.fillStyle = paintToStyle(ctx, style.fill, w, h)!
    ctx.fill()
    ctx.restore()
  }
  if (hasStroke) {
    ctx.lineWidth = style.strokeWidth
    ctx.strokeStyle = paintToStyle(ctx, style.stroke, w, h)!
    ctx.stroke()
  }
}

export function niceTicks(min: number, max: number, count = 4): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1]
  if (min === max) {
    if (min === 0) return [0, 1]
    min = Math.min(0, min)
  }
  const span = max - min || 1
  const step0 = span / count
  const mag = 10 ** Math.floor(Math.log10(step0))
  const norm = step0 / mag
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag
  // 用 floor 起算,保证刻度范围完整包住数据区间,否则曲线会画到坐标轴外面
  const start = Math.floor(min / step + 1e-9) * step
  const ticks: number[] = []
  for (let v = start; v <= max + step * 1e-6; v += step) ticks.push(round(v, 6))
  if (!ticks.length) ticks.push(min, max)
  return ticks
}

export function seriesValues(frame: DataFrame | null, field: string): number[] {
  if (!frame) return []
  return frame.rows.map((r) => {
    const v = r[field]
    return typeof v === 'number' ? v : Number(v) || 0
  })
}

export interface LegendItem {
  name: string
  color: string
  value?: string
}

/** 右上角水平图例 */
export function drawLegend(
  ctx: CanvasRenderingContext2D,
  items: LegendItem[],
  box: { x: number; y: number; w: number; h: number },
  opts: { size?: number; color?: string; align?: 'right' | 'left' } = {}
): void {
  if (!items.length) return
  const size = opts.size ?? 11
  const font = `500 ${size}px "HarmonyOS Sans SC","PingFang SC",system-ui,sans-serif`
  const gap = 16
  const widths = items.map((it) => 8 + 6 + measureWidth(ctx, it.name, font) + (it.value ? 6 + measureWidth(ctx, it.value, font) : 0))
  const total = widths.reduce((a, b) => a + b, 0) + gap * (items.length - 1)
  let x = opts.align === 'left' ? box.x : box.x + box.w - total
  const y = box.y + box.h / 2

  ctx.save()
  ctx.font = font
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  items.forEach((it, i) => {
    ctx.fillStyle = it.color
    ctx.beginPath()
    ctx.arc(x + 3, y, 3, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = opts.color ?? 'rgba(200,225,245,0.75)'
    ctx.fillText(it.name, x + 12, y)
    let cursor = x + 12 + measureWidth(ctx, it.name, font)
    if (it.value) {
      ctx.fillStyle = it.color
      ctx.fillText(it.value, cursor + 6, y)
      cursor += 6 + measureWidth(ctx, it.value, font)
    }
    x += widths[i] + gap
  })
  ctx.restore()
}

/** 横向网格线 + Y 轴刻度标签 */
export function drawYAxis(
  ctx: CanvasRenderingContext2D,
  ticks: number[],
  range: { min: number; max: number },
  box: { x: number; y: number; w: number; h: number },
  opts: { color?: string; labelColor?: string; fontSize?: number; dashed?: boolean; unit?: string }
): void {
  const { min, max } = range
  const span = max - min || 1
  const labelW = box.x - 6
  const size = opts.fontSize ?? 10

  ctx.save()
  ctx.font = `400 ${size}px "DIN Alternate","HarmonyOS Sans SC",system-ui,sans-serif`
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'

  for (const tick of ticks) {
    const ratio = (tick - min) / span
    const y = box.y + box.h - ratio * box.h
    ctx.strokeStyle = opts.color ?? 'rgba(120,170,220,0.16)'
    ctx.lineWidth = 1
    ctx.setLineDash(opts.dashed ? [3, 4] : [])
    ctx.beginPath()
    ctx.moveTo(box.x, y + 0.5)
    ctx.lineTo(box.x + box.w, y + 0.5)
    ctx.stroke()
    ctx.setLineDash([])

    if (labelW > 12) {
      ctx.fillStyle = opts.labelColor ?? 'rgba(140,175,205,0.75)'
      const label = Math.abs(tick) >= 10000 ? `${(tick / 10000).toFixed(tick % 10000 === 0 ? 0 : 1)}万` : formatNumber(tick, tick % 1 === 0 ? 0 : 1)
      ctx.fillText(label, box.x - 8, y)
    }
  }
  ctx.restore()
}

/** 底部 X 轴刻度文字,自动抽稀 */
export function drawXLabels(
  ctx: CanvasRenderingContext2D,
  labels: string[],
  box: { x: number; y: number; w: number; h: number },
  opts: { color?: string; fontSize?: number; step?: number; rotate?: number }
): void {
  if (!labels.length) return
  const size = opts.fontSize ?? 10
  const font = `400 ${size}px "DIN Alternate","HarmonyOS Sans SC",system-ui,sans-serif`
  const slot = box.w / labels.length
  let step = opts.step ?? 1
  if (!opts.step) {
    const w0 = measureWidth(ctx, labels[0] ?? '', font)
    const maxW = Math.max(...labels.slice(0, 12).map((l) => measureWidth(ctx, String(l), font)))
    step = Math.max(1, Math.ceil((maxW + 12) / slot))
  }
  ctx.save()
  ctx.font = font
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  ctx.fillStyle = opts.color ?? 'rgba(140,175,205,0.75)'
  labels.forEach((label, i) => {
    if (i % step !== 0) return
    const x = box.x + slot * (i + 0.5)
    const text = truncate(ctx, String(label), slot * step - 6, font)
    ctx.fillText(text, x, box.y + 6)
  })
  ctx.restore()
}

/** 入场进度 0~1 */
export function introProgress(node: SceneNode, env: RenderEnv, fallbackDuration = 900): number {
  const anim = node.animation
  if (anim?.enter === 'none') return 1
  const duration = anim?.duration ?? fallbackDuration
  const delay = anim?.delay ?? 0
  if (duration <= 0) return 1
  const age = env.ageOf(node.id) - delay
  return easeOutCubic(clamp(age / duration, 0, 1))
}

/** 组件无数据时的占位提示(仅编辑器) */
export function drawEmptyState(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  env: RenderEnv,
  text = '未绑定数据 · 在右侧「数据」面板选择数据集'
): void {
  if (!env.editor) return
  ctx.save()
  ctx.strokeStyle = 'rgba(90,140,200,0.35)'
  ctx.setLineDash([4, 4])
  ctx.lineWidth = 1
  ctx.strokeRect(0.5, 0.5, w - 1, h - 1)
  ctx.setLineDash([])
  drawText(
    ctx,
    text,
    { x: 8, y: 0, w: w - 16, h },
    { size: Math.max(11, Math.min(13, w / 22)), color: 'rgba(130,170,210,0.65)', align: 'center', maxLines: 2 }
  )
  ctx.restore()
}

/** 校验数值,避免 NaN 传播 */
export function safeNum(v: any, fallback = 0): number {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : fallback
}

export function levelColor(level: string, map: Record<string, string>, theme: RenderEnv['theme']): string {
  if (map && map[level]) return map[level]
  const s = String(level)
  if (/严重|critical|error|高/i.test(s)) return '#FF6B6B'
  if (/警告|warn|中/i.test(s)) return theme.accent || '#FFB454'
  return theme.primary || '#33E1ED'
}

export function drawGlowText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  opts: { size: number; weight?: number; color: string; glow?: string; align?: CanvasTextAlign; numeric?: boolean }
): void {
  ctx.save()
  ctx.font = `${opts.weight ?? 600} ${opts.size}px ${opts.numeric === false ? '"HarmonyOS Sans SC","PingFang SC",system-ui,sans-serif' : '"DIN Alternate","Oswald","Bahnschrift","HarmonyOS Sans SC",system-ui,sans-serif'}`
  ctx.textAlign = opts.align ?? 'left'
  ctx.textBaseline = 'middle'
  if (opts.glow) {
    ctx.shadowColor = opts.glow
    ctx.shadowBlur = 14
  }
  ctx.fillStyle = opts.color
  ctx.fillText(text, x, y)
  ctx.restore()
}

/** 带高光的柱状渐变 */
export function barGradient(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  horizontal = false
): CanvasGradient {
  const g = horizontal ? ctx.createLinearGradient(x, y, x + w, y) : ctx.createLinearGradient(x, y, x, y + h)
  g.addColorStop(0, withAlpha(color, 0.95))
  g.addColorStop(1, withAlpha(color, 0.18))
  return g
}
