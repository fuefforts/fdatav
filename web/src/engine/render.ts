import type { Guide, Layer, Rect, SceneNode, ScreenDoc, Vec } from '../types'
import type { RenderEnv } from './env'
import { DEG, applyParentChain, boundsOfPoints, nodeAABB, nodeCorners } from './geometry'
import { paintToStyle } from './paint'
import { RENDERERS } from './registry'
import { clamp, easeOutCubic } from './geometry'

export interface Viewport {
  scale: number
  /** 非等比缩放（发布页「拉伸铺满」用）：不给则等于 scale */
  sx?: number
  sy?: number
  tx: number
  ty: number
}

export interface OverlayState {
  selectedIds: string[]
  hoverId: string | null
  guides: Guide[]
  marquee: Rect | null
}

export interface RenderOptions {
  size: { width: number; height: number }
  overlay: OverlayState
  showGrid: boolean
  showRulers: boolean
  selectedRects?: Rect[]
}

export const ACCENT = '#2E9BFF'

export function toScreen(vp: Viewport, p: Vec): Vec {
  return { x: p.x * vp.scale + vp.tx, y: p.y * vp.scale + vp.ty }
}

export function toWorld(vp: Viewport, p: Vec): Vec {
  return { x: (p.x - vp.tx) / vp.scale, y: (p.y - vp.ty) / vp.scale }
}

/* ------------------------------------------------------------------ *
 * 主渲染
 * ------------------------------------------------------------------ */

export function renderStage(
  ctx: CanvasRenderingContext2D,
  doc: ScreenDoc,
  vp: Viewport,
  env: RenderEnv,
  opts: RenderOptions
): void {
  const { width, height } = opts.size

  // 画布外底色
  ctx.fillStyle = '#070B13'
  ctx.fillRect(0, 0, width, height)

  ctx.save()
  const sxx = vp.sx ?? vp.scale
  const syy = vp.sy ?? vp.scale
  ctx.translate(vp.tx, vp.ty)
  ctx.scale(sxx, syy)

  // 画板投影
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.55)'
  ctx.shadowBlur = 40 / Math.min(sxx, syy)
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, doc.width, doc.height)
  ctx.restore()

  // 裁剪到画板
  ctx.beginPath()
  ctx.rect(0, 0, doc.width, doc.height)
  ctx.clip()

  drawBackground(ctx, doc, env)
  if (opts.showGrid) drawGrid(ctx, doc, vp)

  for (const layer of doc.layers) {
    if (!layer.visible || layer.opacity <= 0) continue
    ctx.save()
    ctx.globalAlpha *= layer.opacity
    if (layer.blend && layer.blend !== 'source-over') {
      ctx.globalCompositeOperation = layer.blend as GlobalCompositeOperation
    }
    for (const node of layer.nodes) renderNode(ctx, node, env)
    ctx.restore()
  }

  ctx.restore()

  // 画板外框
  ctx.save()
  const topLeft = toScreen(vp, { x: 0, y: 0 })
  ctx.strokeStyle = 'rgba(90,140,200,0.35)'
  ctx.lineWidth = 1
  ctx.strokeRect(topLeft.x - 0.5, topLeft.y - 0.5, doc.width * sxx + 1, doc.height * syy + 1)
  ctx.restore()

  if (!env.editor) return
  drawOverlay(ctx, doc, vp, env, opts)
  if (opts.showRulers) drawRulers(ctx, doc, vp, opts)
}

function drawBackground(ctx: CanvasRenderingContext2D, doc: ScreenDoc, env: RenderEnv) {
  const bg = doc.background
  if (bg.type === 'image' && bg.src) {
    // 图片背景：用渲染环境的图片缓存，加载完成后下一帧自然出现
    const img = env.image.get(bg.src)
    if (img && img.width && img.height) {
      const scale = Math.max(doc.width / img.width, doc.height / img.height)
      const dw = img.width * scale
      const dh = img.height * scale
      ctx.drawImage(img, (doc.width - dw) / 2, (doc.height - dh) / 2, dw, dh)
    } else {
      ctx.fillStyle = '#050B17'
      ctx.fillRect(0, 0, doc.width, doc.height)
    }
    if (bg.overlay) {
      ctx.fillStyle = bg.overlay
      ctx.fillRect(0, 0, doc.width, doc.height)
    }
    return
  }
  const paint = bg.type === 'solid' ? { type: 'solid' as const, color: bg.color } : bg
  const style = paintToStyle(ctx, paint as any, doc.width, doc.height)
  ctx.fillStyle = style || '#050B17'
  ctx.fillRect(0, 0, doc.width, doc.height)
}

function drawGrid(ctx: CanvasRenderingContext2D, doc: ScreenDoc, vp: Viewport) {
  const step = Math.max(4, doc.gridSize || 8)
  const screenStep = step * vp.scale
  // 缩得太小就只画主网格线(每 5 格一条),避免糊成一片
  const minorVisible = screenStep >= 6
  const majorEvery = 5
  const stride = minorVisible ? 1 : majorEvery

  ctx.save()
  const line = (x1: number, y1: number, x2: number, y2: number, alpha: number) => {
    ctx.strokeStyle = `rgba(90,150,210,${alpha})`
    ctx.lineWidth = 1 / vp.scale
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    ctx.stroke()
  }
  let i = 0
  for (let x = 0; x <= doc.width; x += step, i++) {
    const isMajor = i % majorEvery === 0
    if (!isMajor && stride > 1) continue
    line(x, 0, x, doc.height, isMajor ? 0.16 : 0.07)
  }
  i = 0
  for (let y = 0; y <= doc.height; y += step, i++) {
    const isMajor = i % majorEvery === 0
    if (!isMajor && stride > 1) continue
    line(0, y, doc.width, y, isMajor ? 0.16 : 0.07)
  }
  ctx.restore()
}

/* ------------------------------------------------------------------ *
 * 节点递归渲染
 * ------------------------------------------------------------------ */

export function renderNode(ctx: CanvasRenderingContext2D, node: SceneNode, env: RenderEnv): void {
  if (!node.visible || node.opacity <= 0) return
  if (node.w <= 0 || node.h <= 0) return

  ctx.save()
  ctx.globalAlpha *= node.opacity

  const cx = node.x + node.w / 2
  const cy = node.y + node.h / 2
  ctx.translate(cx, cy)
  if (node.rotation) ctx.rotate(node.rotation * DEG)
  ctx.translate(-node.w / 2, -node.h / 2)

  // 入场位移 / 缩放
  if (node.animation && node.animation.enter !== 'none' && node.kind !== 'group') {
    const dur = node.animation.duration || 800
    const age = env.ageOf(node.id) - (node.animation.delay || 0)
    const p = dur > 0 ? clamp(age / dur, 0, 1) : 1
    if (p < 1) {
      const e = easeOutCubic(p)
      if (node.animation.enter === 'rise') ctx.translate(0, (1 - e) * 18)
      else if (node.animation.enter === 'scale') {
        ctx.translate(node.w / 2, node.h / 2)
        ctx.scale(0.9 + 0.1 * e, 0.9 + 0.1 * e)
        ctx.translate(-node.w / 2, -node.h / 2)
      }
    }
  }

  if (node.kind === 'group') {
    for (const child of node.children || []) renderNode(ctx, child, env)
  } else {
    const fn = RENDERERS[node.kind]
    if (fn) {
      ctx.save()
      fn(ctx, node, env)
      ctx.restore()
    }
  }

  ctx.restore()
}

/* ------------------------------------------------------------------ *
 * 编辑器叠加层
 * ------------------------------------------------------------------ */

function drawOverlay(
  ctx: CanvasRenderingContext2D,
  doc: ScreenDoc,
  vp: Viewport,
  env: RenderEnv,
  opts: RenderOptions
): void {
  const { overlay } = opts
  ctx.save()

  // 参考线
  for (const g of overlay.guides) {
    const a = g.orientation === 'v' ? toScreen(vp, { x: g.position, y: 0 }) : toScreen(vp, { x: 0, y: g.position })
    const b =
      g.orientation === 'v'
        ? toScreen(vp, { x: g.position, y: doc.height })
        : toScreen(vp, { x: doc.width, y: g.position })
    ctx.strokeStyle = 'rgba(255,80,160,0.9)'
    ctx.lineWidth = 1
    ctx.setLineDash([4, 3])
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
    ctx.stroke()
    ctx.setLineDash([])
  }

  // hover 轮廓（组内元素按祖先变换画，不然会飘到别的地方）
  if (overlay.hoverId && !overlay.selectedIds.includes(overlay.hoverId)) {
    const entry = collectSelected(doc, [overlay.hoverId])[0]
    if (entry) {
      const pts = nodeWorldCorners(entry.node, entry.parents).map((p) => toScreen(vp, p))
      ctx.strokeStyle = 'rgba(46,155,255,0.75)'
      ctx.lineWidth = 1.2
      polyline(ctx, pts, true)
      ctx.stroke()
    }
  }

  // 选中框
  const selected = collectSelected(doc, overlay.selectedIds)
  if (selected.length === 1) {
    drawSingleSelection(ctx, selected[0], vp, doc)
  } else if (selected.length > 1) {
    drawMultiSelection(ctx, selected, vp)
  }

  // 框选
  if (overlay.marquee) {
    const tl = toScreen(vp, { x: overlay.marquee.x, y: overlay.marquee.y })
    const w = overlay.marquee.w * vp.scale
    const h = overlay.marquee.h * vp.scale
    ctx.fillStyle = 'rgba(46,155,255,0.10)'
    ctx.fillRect(tl.x, tl.y, w, h)
    ctx.strokeStyle = ACCENT
    ctx.lineWidth = 1
    ctx.setLineDash([4, 3])
    ctx.strokeRect(tl.x + 0.5, tl.y + 0.5, w, h)
    ctx.setLineDash([])
  }

  ctx.restore()
}

export type HandleId = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'rotate'

export interface HandlePoint {
  id: HandleId
  world: Vec
  screen: Vec
  cursor: string
}

const HANDLE_CURSORS: Record<HandleId, string> = {
  nw: 'nwse-resize',
  n: 'ns-resize',
  ne: 'nesw-resize',
  e: 'ew-resize',
  se: 'nwse-resize',
  s: 'ns-resize',
  sw: 'nesw-resize',
  w: 'ew-resize',
  rotate: 'grab',
}

/** 计算 8 个缩放手柄 + 旋转手柄的世界坐标(跟随节点旋转) */
export function handlePoints(node: SceneNode, vp: Viewport): HandlePoint[] {
  const local: { id: HandleId; x: number; y: number }[] = [
    { id: 'nw', x: 0, y: 0 },
    { id: 'n', x: node.w / 2, y: 0 },
    { id: 'ne', x: node.w, y: 0 },
    { id: 'e', x: node.w, y: node.h / 2 },
    { id: 'se', x: node.w, y: node.h },
    { id: 's', x: node.w / 2, y: node.h },
    { id: 'sw', x: 0, y: node.h },
    { id: 'w', x: 0, y: node.h / 2 },
  ]
  const rad = node.rotation * DEG
  const cx = node.w / 2
  const cy = node.h / 2
  const dir = (lx: number, ly: number): Vec => {
    const vx = lx - cx
    const vy = ly - cy
    return {
      x: node.x + cx + vx * Math.cos(rad) - vy * Math.sin(rad),
      y: node.y + cy + vx * Math.sin(rad) + vy * Math.cos(rad),
    }
  }
  const out: HandlePoint[] = local.map((h) => {
    const world = dir(h.x, h.y)
    return { id: h.id, world, screen: toScreen(vp, world), cursor: HANDLE_CURSORS[h.id] }
  })
  const rotWorld = dir(cx, -26 / vp.scale)
  out.push({ id: 'rotate', world: rotWorld, screen: toScreen(vp, rotWorld), cursor: 'grab' })
  return out
}

function drawSingleSelection(
  ctx: CanvasRenderingContext2D,
  entry: SelectedEntry,
  vp: Viewport,
  doc: ScreenDoc
) {
  const { node, parents } = entry
  const corners = nodeWorldCorners(node, parents)
  const pts = corners.map((p) => toScreen(vp, p))
  ctx.save()
  ctx.strokeStyle = ACCENT
  ctx.lineWidth = 1.5
  polyline(ctx, pts, true)
  ctx.stroke()

  // 尺寸标注
  const ab = boundsOfPoints(corners)
  const tl = toScreen(vp, { x: ab.x, y: ab.y })
  const label = `${Math.round(node.w)} × ${Math.round(node.h)}`
  ctx.font = '600 10px "DIN Alternate",system-ui,sans-serif'
  const tw = ctx.measureText(label).width
  const ly = tl.y + ab.h * vp.scale + 8
  ctx.fillStyle = 'rgba(46,155,255,0.92)'
  roundRectSmall(ctx, tl.x + (ab.w * vp.scale) / 2 - tw / 2 - 5, ly - 7, tw + 10, 15, 3)
  ctx.fill()
  ctx.fillStyle = '#fff'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(label, tl.x + (ab.w * vp.scale) / 2, ly + 0.5)

  // 组内元素：只描边 + 尺寸，不提供手柄（缩放/旋转请对整组操作或先解组）
  if (parents.length > 0) {
    ctx.restore()
    return
  }

  // 旋转手柄连线
  const handles = handlePoints(node, vp)
  const top = handles.find((h) => h.id === 'n')!
  const rot = handles.find((h) => h.id === 'rotate')!
  ctx.strokeStyle = ACCENT
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(top.screen.x, top.screen.y)
  ctx.lineTo(rot.screen.x, rot.screen.y)
  ctx.stroke()

  for (const h of handles) {
    if (h.id === 'rotate') {
      ctx.beginPath()
      ctx.arc(h.screen.x, h.screen.y, 5, 0, Math.PI * 2)
      ctx.fillStyle = '#0B1220'
      ctx.fill()
      ctx.strokeStyle = ACCENT
      ctx.lineWidth = 1.5
      ctx.stroke()
    } else {
      ctx.fillStyle = '#FFFFFF'
      ctx.strokeStyle = ACCENT
      ctx.lineWidth = 1.4
      ctx.fillRect(h.screen.x - 4, h.screen.y - 4, 8, 8)
      ctx.strokeRect(h.screen.x - 4, h.screen.y - 4, 8, 8)
    }
  }
  ctx.restore()
}

function drawMultiSelection(ctx: CanvasRenderingContext2D, entries: SelectedEntry[], vp: Viewport) {
  const union = entries.reduce(
    (acc, e) => {
      const a = boundsOfPoints(nodeWorldCorners(e.node, e.parents))
      return {
        x: Math.min(acc.x, a.x),
        y: Math.min(acc.y, a.y),
        x2: Math.max(acc.x2, a.x + a.w),
        y2: Math.max(acc.y2, a.y + a.h),
      }
    },
    { x: Infinity, y: Infinity, x2: -Infinity, y2: -Infinity }
  )
  const tl = toScreen(vp, { x: union.x, y: union.y })
  const br = toScreen(vp, { x: union.x2, y: union.y2 })
  ctx.save()
  ctx.strokeStyle = ACCENT
  ctx.lineWidth = 1.4
  ctx.setLineDash([5, 3])
  ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y)
  ctx.setLineDash([])
  for (const e of entries) {
    const pts = nodeWorldCorners(e.node, e.parents).map((p) => toScreen(vp, p))
    ctx.strokeStyle = 'rgba(46,155,255,0.45)'
    ctx.lineWidth = 1
    polyline(ctx, pts, true)
    ctx.stroke()
  }
  const label = `${entries.length} 个元素`
  ctx.font = '600 10px "HarmonyOS Sans SC",system-ui,sans-serif'
  const tw = ctx.measureText(label).width
  ctx.fillStyle = 'rgba(46,155,255,0.92)'
  roundRectSmall(ctx, tl.x, tl.y - 20, tw + 12, 16, 3)
  ctx.fill()
  ctx.fillStyle = '#fff'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(label, tl.x + 6, tl.y - 11.5)
  ctx.restore()
}

/* ------------------------------------------------------------------ *
 * 标尺
 * ------------------------------------------------------------------ */

function drawRulers(ctx: CanvasRenderingContext2D, doc: ScreenDoc, vp: Viewport, opts: RenderOptions) {
  const RULER = 20
  const { width, height } = opts.size
  ctx.save()
  ctx.fillStyle = 'rgba(9,14,24,0.96)'
  ctx.fillRect(0, 0, width, RULER)
  ctx.fillRect(0, 0, RULER, height)
  ctx.fillStyle = 'rgba(60,110,170,0.55)'
  ctx.fillRect(0, RULER - 1, width, 1)
  ctx.fillRect(RULER - 1, 0, 1, height)

  const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000]
  const step = steps.find((s) => s * vp.scale >= 64) || 2000

  ctx.font = '9px "DIN Alternate",system-ui,sans-serif'
  ctx.fillStyle = 'rgba(150,190,230,0.65)'
  ctx.textBaseline = 'top'
  ctx.textAlign = 'left'

  const worldStartX = (-vp.tx / vp.scale / step) * step
  const worldEndX = worldStartX + width / vp.scale
  for (let x = Math.floor(worldStartX / step) * step; x <= worldEndX; x += step) {
    const sx = x * vp.scale + vp.tx
    if (sx < RULER) continue
    ctx.fillStyle = 'rgba(70,120,180,0.75)'
    ctx.fillRect(sx, RULER - 6, 1, 6)
    ctx.fillStyle = 'rgba(150,190,230,0.7)'
    ctx.fillText(String(Math.round(x)), sx + 3, 3)
    // 次刻度
    for (let k = 1; k < 5; k++) {
      const ss = sx + (step / 5) * k * vp.scale
      if (ss < RULER || ss > width) continue
      ctx.fillStyle = 'rgba(70,120,180,0.4)'
      ctx.fillRect(ss, RULER - 3, 1, 3)
    }
  }

  const worldStartY = (-vp.ty / vp.scale / step) * step
  const worldEndY = worldStartY + height / vp.scale
  for (let y = Math.floor(worldStartY / step) * step; y <= worldEndY; y += step) {
    const sy = y * vp.scale + vp.ty
    if (sy < RULER) continue
    ctx.fillStyle = 'rgba(70,120,180,0.75)'
    ctx.fillRect(RULER - 6, sy, 6, 1)
    ctx.save()
    ctx.translate(3, sy + 3)
    ctx.rotate(-Math.PI / 2)
    ctx.fillStyle = 'rgba(150,190,230,0.7)'
    ctx.textBaseline = 'bottom'
    ctx.fillText(String(Math.round(y)), 3, 0)
    ctx.restore()
    for (let k = 1; k < 5; k++) {
      const ss = sy + (step / 5) * k * vp.scale
      if (ss < RULER || ss > height) continue
      ctx.fillStyle = 'rgba(70,120,180,0.4)'
      ctx.fillRect(RULER - 3, ss, 3, 1)
    }
  }

  // 选中区域高亮
  const sel = collectSelected(doc, opts.overlay.selectedIds)
  if (sel.length) {
    const union = sel.reduce(
      (acc, e) => {
        const a = boundsOfPoints(nodeWorldCorners(e.node, e.parents))
        return {
          x: Math.min(acc.x, a.x),
          y: Math.min(acc.y, a.y),
          x2: Math.max(acc.x2, a.x + a.w),
          y2: Math.max(acc.y2, a.y + a.h),
        }
      },
      { x: Infinity, y: Infinity, x2: -Infinity, y2: -Infinity }
    )
    ctx.fillStyle = 'rgba(46,155,255,0.55)'
    const sx = union.x * vp.scale + vp.tx
    const sy = union.y * vp.scale + vp.ty
    ctx.fillRect(sx, 0, (union.x2 - union.x) * vp.scale, 3)
    ctx.fillRect(0, sy, 3, (union.y2 - union.y) * vp.scale)
  }

  // 角落方块
  ctx.fillStyle = '#131C2C'
  ctx.fillRect(0, 0, RULER, RULER)
  ctx.strokeStyle = 'rgba(60,110,170,0.55)'
  ctx.strokeRect(0.5, 0.5, RULER - 1, RULER - 1)
  ctx.restore()
}

/* ------------------------------------------------------------------ *
 * 工具
 * ------------------------------------------------------------------ */

function polyline(ctx: CanvasRenderingContext2D, pts: Vec[], close = false) {
  if (!pts.length) return
  ctx.beginPath()
  ctx.moveTo(pts[0].x, pts[0].y)
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y)
  if (close) ctx.closePath()
}

function roundRectSmall(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.arcTo(x + w, y, x + w, y + r, r)
  ctx.lineTo(x + w, y + h - r)
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r)
  ctx.lineTo(x + r, y + h)
  ctx.arcTo(x, y + h, x, y + h - r, r)
  ctx.lineTo(x, y + r)
  ctx.arcTo(x, y, x + r, y, r)
  ctx.closePath()
}

function findAny(nodes: SceneNode[], id: string): SceneNode | null {
  for (const n of nodes) {
    if (n.id === id) return n
    if (n.children) {
      const f = findAny(n.children, id)
      if (f) return f
    }
  }
  return null
}

export interface SelectedEntry {
  node: SceneNode
  /** 祖先组，由近到远；用于把组内元素换算到世界坐标 */
  parents: SceneNode[]
}

export function collectSelected(doc: ScreenDoc, ids: string[]): SelectedEntry[] {
  if (!ids.length) return []
  const set = new Set(ids)
  const out: SelectedEntry[] = []
  const walk = (nodes: SceneNode[], parents: SceneNode[]) => {
    for (const n of nodes) {
      if (set.has(n.id)) {
        out.push({ node: n, parents })
        continue
      }
      if (n.children?.length) walk(n.children, [n, ...parents])
    }
  }
  for (const layer of doc.layers) walk(layer.nodes, [])
  return out
}

/** 节点在世界坐标里的四个角（组内元素会带上祖先变换） */
export function nodeWorldCorners(node: SceneNode, parents: SceneNode[] = []): Vec[] {
  return nodeCorners(node).map((p) => applyParentChain(p, parents))
}
