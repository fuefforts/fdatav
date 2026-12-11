import type { SceneNode, Vec, Rect, Guide } from '../types'

export const DEG = Math.PI / 180

export function nodeCenter(n: { x: number; y: number; w: number; h: number }): Vec {
  return { x: n.x + n.w / 2, y: n.y + n.h / 2 }
}

export function rotatePoint(p: Vec, c: Vec, rad: number): Vec {
  const dx = p.x - c.x
  const dy = p.y - c.y
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos }
}

/** 节点局部坐标(原点在左上角)→ 世界坐标 */
export function localToWorld(n: SceneNode, p: Vec): Vec {
  const rad = n.rotation * DEG
  const cx = n.w / 2
  const cy = n.h / 2
  let vx = p.x - cx
  let vy = p.y - cy
  if (rad !== 0) {
    const cos = Math.cos(rad)
    const sin = Math.sin(rad)
    const rx = vx * cos - vy * sin
    const ry = vx * sin + vy * cos
    vx = rx
    vy = ry
  }
  return { x: n.x + cx + vx, y: n.y + cy + vy }
}

/** 世界坐标 → 节点局部坐标 */
export function worldToLocal(n: SceneNode, p: Vec): Vec {
  const rad = n.rotation * DEG
  const cx = n.w / 2
  const cy = n.h / 2
  let vx = p.x - (n.x + cx)
  let vy = p.y - (n.y + cy)
  if (rad !== 0) {
    const cos = Math.cos(-rad)
    const sin = Math.sin(-rad)
    const rx = vx * cos - vy * sin
    const ry = vx * sin + vy * cos
    vx = rx
    vy = ry
  }
  return { x: vx + cx, y: vy + cy }
}

/** 四角(局部顺序 tl, tr, br, bl) */
export function nodeCorners(n: SceneNode): Vec[] {
  return [
    localToWorld(n, { x: 0, y: 0 }),
    localToWorld(n, { x: n.w, y: 0 }),
    localToWorld(n, { x: n.w, y: n.h }),
    localToWorld(n, { x: 0, y: n.h }),
  ]
}

/** 把「节点局部坐标」沿祖先组由近到远逐层变换到世界坐标 */
export function applyParentChain(p: Vec, parents: SceneNode[]): Vec {
  let q = p
  for (const a of parents) {
    if (a.rotation) {
      const cx = a.w / 2
      const cy = a.h / 2
      const dx = q.x - cx
      const dy = q.y - cy
      const rad = (a.rotation * Math.PI) / 180
      const cos = Math.cos(rad)
      const sin = Math.sin(rad)
      q = { x: a.x + cx + dx * cos - dy * sin, y: a.y + cy + dx * sin + dy * cos }
    } else {
      q = { x: a.x + q.x, y: a.y + q.y }
    }
  }
  return q
}

export function boundsOfPoints(pts: Vec[]): Rect {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of pts) {
    if (p.x < minX) minX = p.x
    if (p.y < minY) minY = p.y
    if (p.x > maxX) maxX = p.x
    if (p.y > maxY) maxY = p.y
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
}

/** 节点旋转后的轴对齐包围盒 */
export function nodeAABB(n: SceneNode): Rect {
  if (!n.rotation) return { x: n.x, y: n.y, w: n.w, h: n.h }
  return boundsOfPoints(nodeCorners(n))
}

export function unionRects(rects: Rect[]): Rect {
  if (!rects.length) return { x: 0, y: 0, w: 0, h: 0 }
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const r of rects) {
    x0 = Math.min(x0, r.x)
    y0 = Math.min(y0, r.y)
    x1 = Math.max(x1, r.x + r.w)
    y1 = Math.max(y1, r.y + r.h)
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return !(a.x + a.w < b.x || b.x + b.w < a.x || a.y + a.h < b.y || b.y + b.h < a.y)
}

export function pointInRect(p: Vec, r: Rect): boolean {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h
}

/** 点在(可能旋转的)矩形节点内 */
export function pointInNode(n: SceneNode, p: Vec, slop = 0): boolean {
  const l = worldToLocal(n, p)
  return l.x >= -slop && l.y >= -slop && l.x <= n.w + slop && l.y <= n.h + slop
}

/** 点在椭圆内 */
export function pointInEllipse(n: SceneNode, p: Vec): boolean {
  if (!pointInNode(n, p)) return false
  const l = worldToLocal(n, p)
  const rx = n.w / 2
  const ry = n.h / 2
  if (rx <= 0 || ry <= 0) return false
  const dx = (l.x - rx) / rx
  const dy = (l.y - ry) / ry
  return dx * dx + dy * dy <= 1
}

export function dist(a: Vec, b: Vec): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

/** 点到线段距离 */
export function distToSegment(p: Vec, a: Vec, b: Vec): number {
  const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2
  if (l2 === 0) return dist(p, a)
  let t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l2
  t = Math.max(0, Math.min(1, t))
  return dist(p, { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) })
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

export function easeOutCubic(t: number): number {
  const x = clamp(t, 0, 1)
  return 1 - (1 - x) ** 3
}

export function easeOutQuint(t: number): number {
  const x = clamp(t, 0, 1)
  return 1 - (1 - x) ** 5
}

export function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * clamp(t, 0, 1)) - 1) / 2
}

/* ------------------------------------------------------------------ *
 * 吸附
 * ------------------------------------------------------------------ */

export interface SnapTargets {
  rects: Rect[]
  artboard: Rect
}

/**
 * 计算拖动时的对齐吸附。
 * @param moving 正在移动元素的包围盒(已经是候选位置)
 * @param threshold 吸附阈值(设计像素)
 */
export function computeSnap(
  moving: Rect,
  targets: SnapTargets,
  threshold: number,
  opts: { grid: boolean; gridSize: number } = { grid: false, gridSize: 8 }
): { dx: number; dy: number; guides: Guide[] } {
  const movingEdgesX = [moving.x, moving.x + moving.w / 2, moving.x + moving.w]
  const movingEdgesY = [moving.y, moving.y + moving.h / 2, moving.y + moving.h]

  const targetXs: number[] = []
  const targetYs: number[] = []
  const { artboard } = targets
  targetXs.push(artboard.x, artboard.x + artboard.w / 2, artboard.x + artboard.w)
  targetYs.push(artboard.y, artboard.y + artboard.h / 2, artboard.y + artboard.h)
  for (const r of targets.rects) {
    targetXs.push(r.x, r.x + r.w / 2, r.x + r.w)
    targetYs.push(r.y, r.y + r.h / 2, r.y + r.h)
  }

  let bestX: { d: number; delta: number; pos: number } | null = null
  let bestY: { d: number; delta: number; pos: number } | null = null

  for (const mx of movingEdgesX) {
    for (const tx of targetXs) {
      const d = Math.abs(tx - mx)
      if (d <= threshold && (!bestX || d < bestX.d)) bestX = { d, delta: tx - mx, pos: tx }
    }
  }
  for (const my of movingEdgesY) {
    for (const ty of targetYs) {
      const d = Math.abs(ty - my)
      if (d <= threshold && (!bestY || d < bestY.d)) bestY = { d, delta: ty - my, pos: ty }
    }
  }

  const guides: Guide[] = []
  let dx = bestX?.delta ?? 0
  let dy = bestY?.delta ?? 0

  if (bestX) guides.push({ orientation: 'v', position: bestX.pos, from: 'node' })
  if (bestY) guides.push({ orientation: 'h', position: bestY.pos, from: 'node' })

  if (opts.grid && !bestX && opts.gridSize > 0) {
    const gx = Math.round(moving.x / opts.gridSize) * opts.gridSize
    if (Math.abs(gx - moving.x) <= opts.gridSize / 2) dx = gx - moving.x
  }
  if (opts.grid && !bestY && opts.gridSize > 0) {
    const gy = Math.round(moving.y / opts.gridSize) * opts.gridSize
    if (Math.abs(gy - moving.y) <= opts.gridSize / 2) dy = gy - moving.y
  }

  return { dx, dy, guides }
}

/** 把角度规整到 (-180, 180] */
export function normalizeAngle(a: number): number {
  let r = a % 360
  if (r <= -180) r += 360
  if (r > 180) r -= 360
  return r
}

export function round(n: number, p = 2): number {
  const f = 10 ** p
  return Math.round(n * f) / f
}
