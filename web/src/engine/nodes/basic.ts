import type { SceneNode } from '../../types'
import type { RenderEnv } from '../env'
import { applyShadow, fillAndStroke, paintToStyle, roundRectPath, withAlpha } from '../paint'
import { drawText } from '../text'
import { drawPanelBackground } from './shared'
import { introProgress } from './shared'

/** 基础矩形 */
export function drawRect(ctx: CanvasRenderingContext2D, node: SceneNode, env: RenderEnv) {
  const { w, h, style } = node
  const p = introProgress(node, env, 500)
  ctx.globalAlpha *= p
  roundRectPath(ctx, 0, 0, w, h, style.radius)
  if (style.fill.type !== 'none') {
    ctx.save()
    applyShadow(ctx, style)
    ctx.fillStyle = paintToStyle(ctx, style.fill, w, h)!
    ctx.fill()
    ctx.restore()
  }
  if (style.stroke.type !== 'none' && style.strokeWidth > 0) {
    ctx.strokeStyle = paintToStyle(ctx, style.stroke, w, h)!
    ctx.lineWidth = style.strokeWidth
    ctx.setLineDash(style.dash || [])
    ctx.stroke()
    ctx.setLineDash([])
  }
}

/** 椭圆 / 圆形 */
export function drawEllipse(ctx: CanvasRenderingContext2D, node: SceneNode, env: RenderEnv) {
  const { w, h, style } = node
  ctx.globalAlpha *= introProgress(node, env, 500)
  ctx.save()
  ctx.beginPath()
  ctx.ellipse(w / 2, h / 2, Math.abs(w / 2), Math.abs(h / 2), 0, 0, Math.PI * 2)
  if (style.fill.type !== 'none') {
    applyShadow(ctx, style)
    ctx.fillStyle = paintToStyle(ctx, style.fill, w, h)!
    ctx.fill()
  }
  ctx.restore()
  if (style.stroke.type !== 'none' && style.strokeWidth > 0) {
    ctx.strokeStyle = paintToStyle(ctx, style.stroke, w, h)!
    ctx.lineWidth = style.strokeWidth
    ctx.setLineDash(style.dash || [])
    ctx.stroke()
    ctx.setLineDash([])
  }
}

/**
 * 直线:两端点用归一化坐标表示(0~1),默认水平中线。
 * 支持箭头,可当作流程连线/装饰分隔线使用。
 */
export function drawLine(ctx: CanvasRenderingContext2D, node: SceneNode, env: RenderEnv) {
  const { w, h, style } = node
  const p = node.props || {}
  const p1 = { x: (p.x1 ?? 0) * w, y: (p.y1 ?? 0.5) * h }
  const p2 = { x: (p.x2 ?? 1) * w, y: (p.y2 ?? 0.5) * h }
  ctx.globalAlpha *= introProgress(node, env, 400)

  const stroke = paintToStyle(ctx, style.stroke, w, h) ?? 'rgba(51,225,237,1)'
  const lw = style.strokeWidth || 1

  ctx.save()
  ctx.strokeStyle = stroke
  ctx.fillStyle = stroke
  ctx.lineWidth = lw
  ctx.setLineDash(style.dash || [])
  if (style.glow?.blur) {
    ctx.shadowColor = style.glow.color
    ctx.shadowBlur = style.glow.blur
  }
  ctx.beginPath()
  ctx.moveTo(p1.x, p1.y)
  ctx.lineTo(p2.x, p2.y)
  ctx.stroke()
  ctx.restore()

  const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x)
  const headSize = p.arrowSize ?? 10
  if (p.arrowEnd) drawArrowHead(ctx, p2, angle, headSize, stroke)
  if (p.arrowStart) drawArrowHead(ctx, p1, angle + Math.PI, headSize, stroke)
}

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  tip: { x: number; y: number },
  angle: number,
  size: number,
  color: string | CanvasGradient
) {
  ctx.save()
  ctx.translate(tip.x, tip.y)
  ctx.rotate(angle)
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(-size, size * 0.42)
  ctx.lineTo(-size * 0.72, 0)
  ctx.lineTo(-size, -size * 0.42)
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill()
  ctx.restore()
}

/** 文本 */
export function drawTextNode(ctx: CanvasRenderingContext2D, node: SceneNode, env: RenderEnv) {
  const { w, h, style } = node
  const p = node.props || {}
  const p2 = introProgress(node, env, 700)

  ctx.save()
  ctx.globalAlpha *= p2
  if (p2 < 1 && node.animation?.enter === 'clip') {
    ctx.beginPath()
    ctx.rect(0, 0, w * p2, h)
    ctx.clip()
  }
  if (style.fill.type === 'solid') {
    // 文本节点也可有底板
    roundRectPath(ctx, 0, 0, w, h, style.radius)
    ctx.fillStyle = paintToStyle(ctx, style.fill, w, h)!
    ctx.fill()
  }
  if (style.glow?.blur) {
    ctx.shadowColor = style.glow.color
    ctx.shadowBlur = style.glow.blur
  }
  drawText(
    ctx,
    String(p.text ?? '文本'),
    { x: p.padding ?? 0, y: p.padding ?? 0, w: w - (p.padding ?? 0) * 2, h: h - (p.padding ?? 0) * 2 },
    {
      size: p.fontSize ?? 24,
      weight: p.fontWeight ?? 500,
      color: p.color ?? '#E8F6FF',
      align: p.align ?? 'left',
      valign: p.valign ?? 'middle',
      lineHeight: p.lineHeight ?? Math.round((p.fontSize ?? 24) * 1.45),
      letterSpacing: p.letterSpacing ?? 0,
      maxLines: p.maxLines,
      numeric: p.numeric,
    }
  )
  ctx.restore()
}

/** 图片:等比裁切 / 完整显示 */
export function drawImageNode(ctx: CanvasRenderingContext2D, node: SceneNode, env: RenderEnv) {
  const { w, h } = node
  const p = node.props || {}
  const p2 = introProgress(node, env, 500)
  ctx.globalAlpha *= p2
  drawPanelBackground(ctx, node, w, h)

  if (!p.src) {
    ctx.save()
    ctx.strokeStyle = 'rgba(90,140,200,0.4)'
    ctx.setLineDash([5, 5])
    ctx.strokeRect(0.5, 0.5, w - 1, h - 1)
    drawText(ctx, '未设置图片', { x: 0, y: 0, w, h }, { size: 12, color: 'rgba(130,170,210,0.7)', align: 'center' })
    ctx.restore()
    return
  }

  const img = env.image.get(p.src)
  if (!img) return
  const radius = node.style.radius
  ctx.save()
  roundRectPath(ctx, 0, 0, w, h, radius)
  ctx.clip()
  const fit = p.fit || 'cover'
  const iw = img.naturalWidth || img.width
  const ih = img.naturalHeight || img.height
  if (!iw || !ih) return
  if (fit === 'fill') {
    ctx.drawImage(img, 0, 0, w, h)
  } else {
    const scale = fit === 'contain' ? Math.min(w / iw, h / ih) : Math.max(w / iw, h / ih)
    const dw = iw * scale
    const dh = ih * scale
    ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh)
  }
  ctx.restore()
}

/** 分组容器:由 renderNode 递归处理,此处仅兜底 */
export function drawGroup(ctx: CanvasRenderingContext2D, node: SceneNode, _env: RenderEnv) {
  const { w, h } = node
  ctx.save()
  ctx.strokeStyle = 'rgba(90,140,200,0.3)'
  ctx.setLineDash([4, 4])
  ctx.strokeRect(0.5, 0.5, w - 1, h - 1)
  ctx.restore()
}
