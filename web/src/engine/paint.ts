import type { Paint, Style, ColorStop } from '../types'
import { DEG } from './geometry'

export function paintToStyle(
  ctx: CanvasRenderingContext2D,
  paint: Paint | undefined,
  w: number,
  h: number
): string | CanvasGradient | null {
  if (!paint || paint.type === 'none') return null
  if (paint.type === 'solid') return paint.color || null

  if (paint.type === 'linear') {
    const rad = (paint.angle ?? 90) * DEG
    const cx = w / 2
    const cy = h / 2
    const len = Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad))
    const dx = Math.cos(rad) * (len / 2)
    const dy = Math.sin(rad) * (len / 2)
    const g = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy)
    for (const s of sortStops(paint.stops)) g.addColorStop(clamp01(s.offset), s.color)
    return g
  }

  // radial
  const r = Math.max(w, h) / 2
  const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, r || 1)
  for (const s of sortStops(paint.stops)) g.addColorStop(clamp01(s.offset), s.color)
  return g
}

function sortStops(stops: ColorStop[] = []): ColorStop[] {
  return [...stops].sort((a, b) => a.offset - b.offset)
}

function clamp01(v: number) {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

export function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number | [number, number, number, number]
): void {
  const max = Math.min(Math.abs(w), Math.abs(h)) / 2
  let r: [number, number, number, number]
  if (typeof radius === 'number') {
    const v = Math.min(Math.max(radius, 0), max)
    r = [v, v, v, v]
  } else {
    r = radius.map((v) => Math.min(Math.max(v || 0, 0), max)) as [number, number, number, number]
  }
  const [tl, tr, br, bl] = r
  ctx.beginPath()
  ctx.moveTo(x + tl, y)
  ctx.lineTo(x + w - tr, y)
  if (tr) ctx.arcTo(x + w, y, x + w, y + tr, tr)
  ctx.lineTo(x + w, y + h - br)
  if (br) ctx.arcTo(x + w, y + h, x + w - br, y + h, br)
  ctx.lineTo(x + bl, y + h)
  if (bl) ctx.arcTo(x, y + h, x, y + h - bl, bl)
  ctx.lineTo(x, y + tl)
  if (tl) ctx.arcTo(x, y, x + tl, y, tl)
  ctx.closePath()
}

/** 给当前 ctx 套上阴影 / 外发光 */
export function applyShadow(ctx: CanvasRenderingContext2D, style: Style): void {
  const { shadow, glow } = style
  if (glow && glow.blur > 0) {
    ctx.shadowColor = glow.color
    ctx.shadowBlur = glow.blur
    ctx.shadowOffsetX = 0
    ctx.shadowOffsetY = 0
  } else if (shadow) {
    ctx.shadowColor = shadow.color
    ctx.shadowBlur = shadow.blur
    ctx.shadowOffsetX = shadow.offsetX
    ctx.shadowOffsetY = shadow.offsetY
  }
}

export function clearShadow(ctx: CanvasRenderingContext2D): void {
  ctx.shadowColor = 'transparent'
  ctx.shadowBlur = 0
  ctx.shadowOffsetX = 0
  ctx.shadowOffsetY = 0
}

export function applyDash(ctx: CanvasRenderingContext2D, dash: number[] | undefined): void {
  if (dash && dash.length) ctx.setLineDash(dash)
  else ctx.setLineDash([])
}

export function fillAndStroke(
  ctx: CanvasRenderingContext2D,
  style: Style,
  w: number,
  h: number,
  path?: () => void
): void {
  const build = path ?? (() => ctx.rect(0, 0, w, h))
  const fill = paintToStyle(ctx, style.fill, w, h)
  const stroke = paintToStyle(ctx, style.stroke, w, h)

  if (fill) {
    ctx.save()
    applyShadow(ctx, style)
    build()
    ctx.fillStyle = fill
    ctx.fill()
    ctx.restore()
  }
  if (stroke && style.strokeWidth > 0) {
    build()
    ctx.strokeStyle = stroke
    ctx.lineWidth = style.strokeWidth
    applyDash(ctx, style.dash)
    ctx.stroke()
    ctx.setLineDash([])
  }
}

/* ------------------------------------------------------------------ *
 * 颜色工具
 * ------------------------------------------------------------------ */

export function withAlpha(color: string, alpha: number): string {
  if (!color) return `rgba(0,0,0,${alpha})`
  if (color.startsWith('#')) {
    let hex = color.slice(1)
    if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('')
    const n = parseInt(hex, 16)
    const r = (n >> 16) & 255
    const g = (n >> 8) & 255
    const b = n & 255
    return `rgba(${r},${g},${b},${alpha})`
  }
  if (color.startsWith('rgb(')) {
    return color.replace('rgb(', 'rgba(').replace(')', `,${alpha})`)
  }
  return color
}

export function shade(color: string, amount: number): string {
  // amount > 0 变亮, < 0 变暗
  if (!color.startsWith('#')) return color
  let hex = color.slice(1)
  if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('')
  const n = parseInt(hex, 16)
  const clampByte = (v: number) => Math.max(0, Math.min(255, Math.round(v)))
  const r = clampByte(((n >> 16) & 255) + 255 * amount)
  const g = clampByte(((n >> 8) & 255) + 255 * amount)
  const b = clampByte((n & 255) + 255 * amount)
  return `rgb(${r},${g},${b})`
}
