import type { HitResult, Layer, Rect, SceneNode, ScreenDoc, Vec } from '../types'
import { distToSegment, nodeAABB, pointInEllipse, pointInNode, rectsIntersect } from './geometry'

/**
 * 命中测试:从最上层图层、最上层节点开始,返回最上面的命中项。
 * 返回的 path 是从图层根到实际命中节点的 id 链,调用方据此决定
 * 选中顶层节点(group)还是最深节点(alt 点击)。
 */
export function hitTest(doc: ScreenDoc, point: Vec, opts: { slop?: number; ignoreLayers?: Set<string> } = {}): HitResult | null {
  const slop = opts.slop ?? 4
  for (let li = doc.layers.length - 1; li >= 0; li--) {
    const layer = doc.layers[li]
    if (!layer.visible || layer.locked) continue
    if (opts.ignoreLayers?.has(layer.id)) continue
    const hit = hitInNodes(layer.nodes, point, slop, [])
    if (hit) return { layerId: layer.id, ...hit }
  }
  return null
}

function hitInNodes(nodes: SceneNode[], point: Vec, slop: number, prefix: string[]): { nodeId: string; node: SceneNode; path: string[] } | null {
  for (let i = nodes.length - 1; i >= 0; i--) {
    const node = nodes[i]
    if (!node.visible) continue
    const path = [...prefix, node.id]

    if (node.kind === 'group' && node.children?.length) {
      // group 命中:点在组内,且递归命中子节点
      if (pointInNode(node, point, 0)) {
        const childHit = hitInNodes(node.children, worldToGroupLocal(node, point), slop, path)
        if (childHit) return childHit
        return { nodeId: node.id, node, path }
      }
      continue
    }

    if (node.locked) continue
    if (shapeHit(node, point, slop)) {
      return { nodeId: node.id, node, path }
    }
  }
  return null
}

/** 组内子节点坐标相对组原点 */
function worldToGroupLocal(group: SceneNode, p: Vec): Vec {
  if (!group.rotation) return { x: p.x - group.x, y: p.y - group.y }
  // 组旋转:先反向旋转到组的局部坐标系
  const rad = (-group.rotation * Math.PI) / 180
  const cx = group.x + group.w / 2
  const cy = group.y + group.h / 2
  const dx = p.x - cx
  const dy = p.y - cy
  const rx = dx * Math.cos(rad) - dy * Math.sin(rad)
  const ry = dx * Math.sin(rad) + dy * Math.cos(rad)
  return { x: rx + group.w / 2, y: ry + group.h / 2 }
}

function shapeHit(node: SceneNode, point: Vec, slop: number): boolean {
  switch (node.kind) {
    case 'ellipse':
      return pointInEllipse(node, point)
    case 'line': {
      const p = node.props || {}
      const a = { x: node.x + (p.x1 ?? 0) * node.w, y: node.y + (p.y1 ?? 0.5) * node.h }
      const b = { x: node.x + (p.x2 ?? 1) * node.w, y: node.y + (p.y2 ?? 0.5) * node.h }
      // 简易:不处理旋转线的吸附,旋转后的线也按包围盒兜底
      return distToSegment(point, a, b) <= Math.max(slop, node.style.strokeWidth + 4) + 4
    }
    default:
      return pointInNode(node, point, 0)
  }
}

/** 框选:返回与矩形相交的顶层节点 */
export function nodesInRect(nodes: SceneNode[], rect: Rect): SceneNode[] {
  return nodes.filter((n) => n.visible && !n.locked && rectsIntersect(nodeAABB(n), rect))
}

export function hitTestList(doc: ScreenDoc, rect: Rect): HitResult[] {
  const out: HitResult[] = []
  for (const layer of doc.layers) {
    if (!layer.visible || layer.locked) continue
    for (const node of nodesInRect(layer.nodes, rect)) {
      out.push({ layerId: layer.id, nodeId: node.id, node, path: [node.id] })
    }
  }
  return out
}

/** 在图层的节点树里按 id 查找 */
export function findNode(nodes: SceneNode[], id: string): SceneNode | null {
  for (const n of nodes) {
    if (n.id === id) return n
    if (n.children) {
      const found = findNode(n.children, id)
      if (found) return found
    }
  }
  return null
}

export function findLayer(doc: ScreenDoc, layerId: string): Layer | null {
  return doc.layers.find((l) => l.id === layerId) || null
}

export function findNodeInDoc(doc: ScreenDoc, nodeId: string): { layer: Layer; node: SceneNode; parent: SceneNode | null } | null {
  for (const layer of doc.layers) {
    const res = findInTree(layer.nodes, nodeId, null)
    if (res) return { layer, ...res }
  }
  return null
}

function findInTree(nodes: SceneNode[], id: string, parent: SceneNode | null): { node: SceneNode; parent: SceneNode | null } | null {
  for (const n of nodes) {
    if (n.id === id) return { node: n, parent }
    if (n.children) {
      const r = findInTree(n.children, id, n)
      if (r) return r
    }
  }
  return null
}
