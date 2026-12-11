import type { SceneNode } from '../../types'
import type { RenderEnv } from '../env'
import { applyShadow, paintToStyle, roundRectPath, withAlpha } from '../paint'
import { drawText, measureWidth } from '../text'
import { introProgress } from './shared'

/**
 * 装饰组件:面板边框、大屏标题、四角定位、扫描线、点阵、光环。
 * 全部用 Canvas 手绘,不依赖任何图片素材。
 */

export function drawDeco(ctx: CanvasRenderingContext2D, node: SceneNode, env: RenderEnv) {
  const variant = node.props?.variant || 'panel'
  switch (variant) {
    case 'title':
      return drawTitle(ctx, node, env)
    case 'corners':
      return drawCorners(ctx, node, env)
    case 'scanline':
      return drawScanline(ctx, node, env)
    case 'dotgrid':
      return drawDotGrid(ctx, node, env)
    case 'ring':
      return drawRing(ctx, node, env)
    case 'panel':
    default:
      return drawDecoPanel(ctx, node, env)
  }
}

/* ------------------------------------------------------------------ */

function drawDecoPanel(ctx: CanvasRenderingContext2D, node: SceneNode, env: RenderEnv) {
  const { w, h, style } = node
  const p = node.props || {}
  const accent = p.accent || env.theme.primary || '#33E1ED'
  const p2 = introProgress(node, env, 520)
  ctx.globalAlpha *= p2

  // 底板
  if (style.fill.type !== 'none') {
    roundRectPath(ctx, 0, 0, w, h, style.radius)
    ctx.save()
    applyShadow(ctx, style)
    ctx.fillStyle = paintToStyle(ctx, style.fill, w, h)!
    ctx.fill()
    ctx.restore()
  }

  // 边框 + 四角折线
  if (p.bracket !== false) {
    const len = p.bracketLength ?? 14
    ctx.save()
    ctx.strokeStyle = withAlpha(accent, 0.85)
    ctx.lineWidth = p.strokeWidth ?? 1.5
    ctx.lineCap = 'square'
    const x = 0.5
    const y = 0.5
    const x2 = w - 0.5
    const y2 = h - 0.5
    const seg = (pts: number[][]) => {
      ctx.beginPath()
      pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)))
      ctx.stroke()
    }
    seg([[x, y + len], [x, y], [x + len, y]])
    seg([[x2 - len, y], [x2, y], [x2, y + len]])
    seg([[x2, y2 - len], [x2, y2], [x2 - len, y2]])
    seg([[x + len, y2], [x, y2], [x, y2 - len]])
    ctx.restore()
  }

  // 极淡的内描边
  ctx.save()
  ctx.strokeStyle = withAlpha(accent, 0.18)
  ctx.lineWidth = 1
  roundRectPath(ctx, 1, 1, w - 2, h - 2, style.radius)
  ctx.stroke()
  ctx.restore()

  // 顶部高光条
  const topGrad = ctx.createLinearGradient(0, 0, w, 0)
  topGrad.addColorStop(0, withAlpha(accent, 0.9))
  topGrad.addColorStop(0.35, withAlpha(accent, 0.25))
  topGrad.addColorStop(1, withAlpha(accent, 0))
  ctx.fillStyle = topGrad
  ctx.fillRect(0, 0, w, 1.5)

  if (p.showTitle === false) return

  // 标题
  const titleSize = p.titleSize ?? 15
  const titleY = 24
  ctx.save()
  ctx.fillStyle = withAlpha(accent, 0.95)
  ctx.fillRect(16, titleY - 8, 3, 16)
  ctx.restore()

  drawText(
    ctx,
    String(p.title ?? '面板标题'),
    { x: 26, y: titleY - 12, w: Math.max(40, w - 150), h: 24 },
    { size: titleSize, weight: 600, color: '#EAF6FF', align: 'left', valign: 'middle', maxLines: 1 }
  )

  if (p.subtitle) {
    drawText(
      ctx,
      String(p.subtitle).toUpperCase(),
      { x: w - 160, y: titleY - 12, w: 144, h: 24 },
      {
        size: 9,
        weight: 500,
        color: withAlpha(accent, 0.55),
        align: 'right',
        valign: 'middle',
        letterSpacing: 1.6,
        maxLines: 1,
      }
    )
  }

  // 标题下分隔线
  const divGrad = ctx.createLinearGradient(16, 0, w - 16, 0)
  divGrad.addColorStop(0, withAlpha(accent, 0.45))
  divGrad.addColorStop(0.4, withAlpha(accent, 0.14))
  divGrad.addColorStop(1, withAlpha(accent, 0))
  ctx.fillStyle = divGrad
  ctx.fillRect(16, 44, w - 32, 1)
}

function drawTitle(ctx: CanvasRenderingContext2D, node: SceneNode, env: RenderEnv) {
  const { w, h, style } = node
  const p = node.props || {}
  const accent = p.accent || env.theme.primary || '#33E1ED'
  const p2 = introProgress(node, env, 800)
  ctx.globalAlpha *= p2

  if (style.fill.type !== 'none') {
    ctx.fillStyle = paintToStyle(ctx, style.fill, w, h)!
    ctx.fillRect(0, 0, w, h)
  }

  // 顶部渐变底
  const bandH = h * 0.92
  const band = ctx.createLinearGradient(0, 0, 0, bandH)
  band.addColorStop(0, 'rgba(22,70,130,0.55)')
  band.addColorStop(0.55, 'rgba(14,44,86,0.22)')
  band.addColorStop(1, 'rgba(8,22,44,0)')
  ctx.fillStyle = band
  ctx.fillRect(0, 0, w, bandH)

  // 扫描横纹
  ctx.save()
  ctx.globalAlpha *= 0.5
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = withAlpha(accent, 0.06 - i * 0.012)
    ctx.fillRect(w * 0.12, 6 + i * 3, w * 0.76, 1)
  }
  ctx.restore()

  const cx = w / 2
  const size = p.fontSize ?? 40
  const mainY = h * 0.46

  // 主标题
  ctx.save()
  ctx.font = `700 ${size}px "HarmonyOS Sans SC","PingFang SC",system-ui,sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.letterSpacing = `${p.letterSpacing ?? 2}px`
  const text = String(p.text ?? node.name)

  // 描边光晕
  ctx.shadowColor = withAlpha(accent, 0.85)
  ctx.shadowBlur = 26
  ctx.fillStyle = '#F2FBFF'
  ctx.fillText(text, cx, mainY)
  ctx.shadowBlur = 0
  const grad = ctx.createLinearGradient(0, mainY - size / 2, 0, mainY + size / 2)
  grad.addColorStop(0, '#FFFFFF')
  grad.addColorStop(0.6, '#CDEFFF')
  grad.addColorStop(1, withAlpha(accent, 0.95))
  ctx.fillStyle = grad
  ctx.fillText(text, cx, mainY)
  const titleW = ctx.measureText(text).width
  ctx.restore()

  // 副标题
  if (p.subtitle) {
    drawText(
      ctx,
      String(p.subtitle).toUpperCase(),
      { x: cx - w / 2, y: mainY + size * 0.62, w, h: 22 },
      { size: 11, weight: 500, color: withAlpha(accent, 0.7), align: 'center', letterSpacing: 6, maxLines: 1 }
    )
  }

  // 两侧装饰线
  const sideY = mainY
  const gap = 28
  const maxSide = w / 2 - titleW / 2 - gap - 20
  if (maxSide > 40) {
    for (const dir of [-1, 1]) {
      const x0 = cx + dir * (titleW / 2 + gap)
      const x1 = cx + dir * (titleW / 2 + gap + Math.min(maxSide, 260))
      const g = ctx.createLinearGradient(x0, 0, x1, 0)
      g.addColorStop(0, withAlpha(accent, 0.75))
      g.addColorStop(1, withAlpha(accent, 0))
      ctx.strokeStyle = g
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(x0, sideY)
      ctx.lineTo(x1, sideY)
      ctx.stroke()
      // 菱形端点
      ctx.save()
      ctx.translate(x0, sideY)
      ctx.rotate(Math.PI / 4)
      ctx.fillStyle = withAlpha(accent, 0.9)
      ctx.fillRect(-2.5, -2.5, 5, 5)
      ctx.restore()
    }
  }

  // 底部主线
  const baseGrad = ctx.createLinearGradient(0, 0, w, 0)
  baseGrad.addColorStop(0, withAlpha(accent, 0))
  baseGrad.addColorStop(0.3, withAlpha(accent, 0.35))
  baseGrad.addColorStop(0.5, withAlpha(accent, 0.85))
  baseGrad.addColorStop(0.7, withAlpha(accent, 0.35))
  baseGrad.addColorStop(1, withAlpha(accent, 0))
  ctx.fillStyle = baseGrad
  ctx.fillRect(0, h - 2, w, 2)
}

function drawCorners(ctx: CanvasRenderingContext2D, node: SceneNode, env: RenderEnv) {
  const { w, h } = node
  const p = node.props || {}
  const color = p.color || env.theme.primary || '#33E1ED'
  const size = p.size ?? 26
  const lw = p.strokeWidth ?? 2
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = lw
  ctx.lineCap = 'square'
  const m = lw / 2
  const seg = (pts: number[][]) => {
    ctx.beginPath()
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)))
    ctx.stroke()
  }
  seg([[m, m + size], [m, m], [m + size, m]])
  seg([[w - m - size, m], [w - m, m], [w - m, m + size]])
  seg([[w - m, h - m - size], [w - m, h - m], [w - m - size, h - m]])
  seg([[m + size, h - m], [m, h - m], [m, h - m - size]])
  ctx.restore()
}

function drawScanline(ctx: CanvasRenderingContext2D, node: SceneNode, env: RenderEnv) {
  const { w, h } = node
  const p = node.props || {}
  const color = p.color || 'rgba(51,225,237,0.06)'
  const lineW = p.lineWidth ?? 2
  const gap = Math.max(2, p.gap ?? 6)
  const speed = p.speed ?? 40

  ctx.save()
  ctx.fillStyle = color
  for (let y = 0; y < h; y += gap) {
    ctx.fillRect(0, y, w, lineW)
  }
  // 移动的亮带
  const bandY = ((env.t * speed) / 1000) % (h + 120) - 60
  const band = ctx.createLinearGradient(0, bandY - 60, 0, bandY + 60)
  band.addColorStop(0, withAlpha(env.theme.primary, 0))
  band.addColorStop(0.5, withAlpha(env.theme.primary, 0.10))
  band.addColorStop(1, withAlpha(env.theme.primary, 0))
  ctx.globalCompositeOperation = 'lighter'
  ctx.fillStyle = band
  ctx.fillRect(0, bandY - 60, w, 120)
  ctx.restore()
}

function drawDotGrid(ctx: CanvasRenderingContext2D, node: SceneNode, env: RenderEnv) {
  const { w, h } = node
  const p = node.props || {}
  const gap = Math.max(4, p.gap ?? 24)
  const r = Math.max(0.4, p.dotRadius ?? 1)
  ctx.save()
  ctx.fillStyle = p.color || 'rgba(90,160,220,0.20)'
  for (let y = gap / 2; y < h; y += gap) {
    for (let x = gap / 2; x < w; x += gap) {
      ctx.fillRect(x, y, r * 2, r * 2)
    }
  }
  ctx.restore()
}

function drawRing(ctx: CanvasRenderingContext2D, node: SceneNode, env: RenderEnv) {
  const { w, h } = node
  const p = node.props || {}
  const color = p.color || env.theme.primary
  const count = p.count ?? 3
  const cx = w / 2
  const cy = h / 2
  const maxR = Math.min(w, h) / 2 - 2

  ctx.save()
  for (let i = 0; i < count; i++) {
    const r = maxR * (1 - i * 0.18)
    if (r <= 0) continue
    const phase = (env.t / (3200 + i * 900)) * Math.PI * 2 * (i % 2 === 0 ? 1 : -1)
    ctx.strokeStyle = withAlpha(color, 0.5 - i * 0.12)
    ctx.lineWidth = 1.5
    ctx.setLineDash([r * 1.1, r * 0.5])
    ctx.lineDashOffset = -phase * r * 0.5
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.setLineDash([])
  ctx.restore()
}
