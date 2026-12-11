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
  // 支持多点折线（模板里管路/流程线就是折线）
  const pts: { x: number; y: number }[] =
    Array.isArray(p.points) && p.points.length > 1
      ? p.points.map((pt: any) => ({ x: (Number(pt?.x) || 0) * w, y: (Number(pt?.y) || 0) * h }))
      : [
          { x: (p.x1 ?? 0) * w, y: (p.y1 ?? 0.5) * h },
          { x: (p.x2 ?? 1) * w, y: (p.y2 ?? 0.5) * h },
        ]
  ctx.globalAlpha *= introProgress(node, env, 400)

  const stroke = paintToStyle(ctx, style.stroke, w, h) ?? 'rgba(51,225,237,1)'
  const lw = style.strokeWidth || 1

  const path = () => {
    ctx.beginPath()
    ctx.moveTo(pts[0].x, pts[0].y)
    if (p.curve && pts.length > 2) {
      // Catmull-Rom → 三次贝塞尔，让折线变成顺滑曲线（2D 场景的管路）
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i - 1] || pts[i]
        const p1 = pts[i]
        const p2 = pts[i + 1]
        const p3 = pts[i + 2] || p2
        const c1x = p1.x + (p2.x - p0.x) / 6
        const c1y = p1.y + (p2.y - p0.y) / 6
        const c2x = p2.x - (p3.x - p1.x) / 6
        const c2y = p2.y - (p3.y - p1.y) / 6
        ctx.bezierCurveTo(c1x, c1y, c2x, c2y, p2.x, p2.y)
      }
    } else {
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y)
    }
  }

  ctx.save()
  ctx.strokeStyle = stroke
  ctx.fillStyle = stroke
  ctx.lineWidth = lw
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.setLineDash(style.dash || [])
  if (style.glow?.blur) {
    ctx.shadowColor = style.glow.color
    ctx.shadowBlur = style.glow.blur
  }
  path()
  ctx.stroke()

  // 线条动画：按 le5le 的三种类型还原
  //  normal = 亮段从一端长到另一端（默认）；beads = 移动的短虚线；dot = 沿线跑的点
  if (p.flow) {
    const sampled = samplePath(pts, !!p.curve)
    const len = Math.max(1, pathLength(sampled))
    const speed = Number(p.flowSpeed) || 120
    const prog = (env.t / 1000) * speed
    const pos = p.reverse ? prog % len : len - (prog % len)
    ctx.save()
    ctx.strokeStyle = String(p.flowColor || stroke)
    ctx.lineWidth = Math.max(0.6, Number(p.flowWidth) || lw)
    if (p.flow === 'beads') {
      // le5le: 虚线间隔按 lineWidth 算，最小 5；支持自定义虚线样式
      const r = Math.max(5, Number(p.flowBase) || lw)
      ctx.setLineDash(Array.isArray(p.flowDash) && p.flowDash.length ? p.flowDash.map(Number) : [r, r * 2])
      ctx.lineDashOffset = pos
    } else if (p.flow === 'dot') {
      const r = Math.max(6, Number(p.dotSize) || lw * 2)
      // 圆点的大小来自线宽（0.1 长的圆头虚线 = 一个点）
      ctx.lineWidth = Math.max(r, Number(p.flowWidth) || 0)
      ctx.setLineDash([0.1, len])
      ctx.lineDashOffset = pos
    } else if (p.flow === 'waterdrop' || p.flow === 'arrow') {
      // 水珠 / 箭头：沿路径按间隔排布，整体向前流动（只画图形，不描整条线）
      const gap = Math.max(16, Number(p.interval) || 100)
      const size = Math.max(7, (Number(p.flowWidth) || 3) * 2.6)
      const start = ((env.t / 1000) * speed) % gap
      const sampled = samplePath(pts, !!p.curve)
      ctx.setLineDash([])
      ctx.fillStyle = String(p.flowColor || stroke)
      if (p.flowGlow) {
        ctx.shadowColor = String(p.flowColor || stroke)
        ctx.shadowBlur = size * 2
      }
      for (let d = start; d < len; d += gap) {
        const at = pointAt(sampled, p.reverse ? len - d : d)
        ctx.save()
        ctx.translate(at.x, at.y)
        ctx.rotate(at.angle + (p.reverse ? Math.PI : 0))
        if (p.flow === 'arrow') {
          ctx.beginPath()
          ctx.moveTo(size * 0.9, 0)
          ctx.lineTo(-size * 1.1, size * 0.7)
          ctx.lineTo(-size * 0.7, 0)
          ctx.lineTo(-size * 1.1, -size * 0.7)
          ctx.closePath()
          ctx.fill()
        } else {
          // 水珠：圆头 + 向后收的尾巴
          const r = size * 0.55
          ctx.beginPath()
          ctx.arc(0, 0, r, 0, Math.PI * 2)
          ctx.fill()
          ctx.beginPath()
          ctx.moveTo(-r * 0.5, -r * 0.9)
          ctx.lineTo(-size * 2.1, 0)
          ctx.lineTo(-r * 0.5, r * 0.9)
          ctx.closePath()
          ctx.fill()
        }
        ctx.restore()
      }
    } else if (p.flow === 'custom') {
      // 自定义动画：图片（或图标）沿路径排列并向前流动
      const imgs: string[] = Array.isArray(p.customImages) ? p.customImages : []
      const gap = Math.max(16, Number(p.interval) || 120)
      const size = Math.max(8, Number(p.customSize) || 32)
      const start = ((env.t / 1000) * speed) % gap
      const sampled = samplePath(pts, !!p.curve)
      ctx.setLineDash([])
      for (let d = start; d < len; d += gap) {
        const at = pointAt(sampled, p.reverse ? len - d : d)
        const src = imgs[Math.round(d / gap) % imgs.length]
        const img = src ? env.image.get(src) : null
        ctx.save()
        ctx.translate(at.x, at.y)
        ctx.rotate(at.angle + (p.reverse ? Math.PI : 0))
        if (img) {
          const iw = img.naturalWidth || size
          const ih = img.naturalHeight || size
          const k = size / Math.max(iw, ih)
          ctx.drawImage(img, (-iw * k) / 2, (-ih * k) / 2, iw * k, ih * k)
        } else {
          // 图片没加载好时先画个小圆点占位
          ctx.beginPath()
          ctx.arc(0, 0, size * 0.18, 0, Math.PI * 2)
          ctx.fillStyle = String(p.flowColor || stroke)
          ctx.fill()
        }
        ctx.restore()
      }
    } else if (p.flow === 'breath') {
      const k = 0.5 - 0.5 * Math.cos((2 * Math.PI * ((env.t / 1000) * speed)) / len)
      ctx.lineWidth = Math.max(0.6, lw + ((Number(p.flowWidth) || lw) - lw) * k)
      ctx.setLineDash([])
    } else {
      // Normal：先用 [animatePos, 剩余] 画出「亮的一段」，reverse 时从末端往前长
      const cur = p.reverse ? (prog % len) : (prog % len)
      if (p.reverse) {
        ctx.lineDashOffset = Number.EPSILON
        ctx.setLineDash([0, len - cur + 1, cur])
      } else {
        ctx.setLineDash([cur, len + 0.01 - cur])
      }
    }
    // le5le 默认不加辉光；只有显式开了 flowGlow 才画
    if (p.flowGlow && typeof p.flowColor === 'string') {
      ctx.shadowColor = p.flowColor
      ctx.shadowBlur = Math.max(2, Number(p.flowWidth) * 2 || lw * 2)
    }
    if (p.flow !== 'waterdrop' && p.flow !== 'arrow' && p.flow !== 'custom') {
      path()
      ctx.stroke()
    }
    ctx.restore()
  }
  ctx.restore()

  const last = pts[pts.length - 1]
  const prev = pts[pts.length - 2] || last
  const angle = Math.atan2(last.y - prev.y, last.x - prev.x)
  const headSize = p.arrowSize ?? 10
  if (p.arrowEnd) drawArrowHead(ctx, last, angle, headSize, stroke)
  if (p.arrowStart) drawArrowHead(ctx, pts[0], angle + Math.PI, headSize, stroke)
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

/** 把折线/曲线采样成密集点，用于算长度和沿线放动画 */
function samplePath(pts: { x: number; y: number }[], curve: boolean, perSegment = 12) {
  if (!curve || pts.length < 3) return pts
  const out = [pts[0]]
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i]
    const p1 = pts[i]
    const p2 = pts[i + 1]
    const p3 = pts[i + 2] || p2
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 }
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 }
    for (let k = 1; k <= perSegment; k++) {
      const t = k / perSegment
      const mt = 1 - t
      out.push({
        x: mt * mt * mt * p1.x + 3 * mt * mt * t * c1.x + 3 * mt * t * t * c2.x + t * t * t * p2.x,
        y: mt * mt * mt * p1.y + 3 * mt * mt * t * c1.y + 3 * mt * t * t * c2.y + t * t * t * p2.y,
      })
    }
  }
  return out
}

function pathLength(pts: { x: number; y: number }[]): number {
  let len = 0
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y)
  return len
}

/** 沿线取点：返回 { x, y, angle } */
function pointAt(pts: { x: number; y: number }[], dist: number) {
  let d = Math.max(0, dist)
  for (let i = 1; i < pts.length; i++) {
    const seg = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y)
    if (d <= seg || i === pts.length - 1) {
      const t = seg > 0 ? Math.min(1, d / seg) : 0
      return {
        x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t,
        y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t,
        angle: Math.atan2(pts[i].y - pts[i - 1].y, pts[i].x - pts[i - 1].x),
      }
    }
    d -= seg
  }
  const a = pts[pts.length - 1]
  return { x: a.x, y: a.y, angle: 0 }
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
      italic: !!p.italic,
      family: p.fontFamily,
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
