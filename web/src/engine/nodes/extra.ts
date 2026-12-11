import type { DataFrame, SceneNode } from '../../types'
import type { RenderEnv } from '../env'
import { resolveFrame } from '../env'
import { roundRectPath, withAlpha } from '../paint'
import { formatNumber, measureWidth, truncate } from '../text'
import { clamp, easeOutCubic } from '../geometry'
import { renderNode } from '../render'
import type { ScreenDoc } from '../../types'
import { paintToStyle } from '../paint'
import { drawEmptyState, drawPanelBackground, introProgress, niceTicks, safeNum } from './shared'

/**
 * 扩展组件：拓扑图 / 漏斗图 / 水波球 / 翻牌数字 / 散点图 / 词云 / 状态灯
 * 全部为 Canvas 2D 手写，不依赖任何图表库。
 */

const ZH_FONT = '"HarmonyOS Sans SC","PingFang SC",system-ui,sans-serif'
const NUM_FONT = '"DIN Alternate","Oswald","Bahnschrift","HarmonyOS Sans SC",system-ui,sans-serif'

const STATUS_COLOR: Record<string, string> = {
  ok: '#3DDC97',
  warn: '#FFB454',
  error: '#FF6B6B',
  idle: 'rgba(140,180,215,0.55)',
}
const STATUS_TEXT: Record<string, string> = { ok: '正常', warn: '告警', error: '故障', idle: '空闲' }

/** 把各种写法归一到 ok / warn / error / idle */
function normalizeStatus(v?: string): string {
  const s = String(v ?? '').trim().toLowerCase()
  if (!s) return 'ok'
  if (s in STATUS_COLOR) return s
  if (/正常|健康|在线|成功|ok|up|online|healthy|success|good/.test(s)) return 'ok'
  if (/告警|预警|警告|降级|拥塞|warn|degrad|slow|busy/.test(s)) return 'warn'
  if (/故障|异常|离线|失败|断开|err|error|down|offline|fail|bad/.test(s)) return 'error'
  return 'idle'
}

function statusColor(s?: string): string {
  return STATUS_COLOR[normalizeStatus(s)] ?? STATUS_COLOR.idle
}

function firstStringCol(frame: DataFrame | null, prefer?: string): string {
  // 预设字段只在数据里真的存在时才算数，换数据集后能自动回落
  if (prefer && (!frame || frame.columns.some((c) => c.key === prefer))) return prefer
  if (!frame) return ''
  return frame.columns.find((c) => c.type === 'string')?.key || frame.columns[0]?.key || ''
}

function firstNumberCol(frame: DataFrame | null, prefer?: string, skip: string[] = []): string {
  if (prefer && (!frame || frame.columns.some((c) => c.key === prefer))) return prefer
  if (!frame) return ''
  return frame.columns.filter((c) => c.type === 'number' && !skip.includes(c.key))[0]?.key || ''
}

function colorsOf(node: SceneNode, env: RenderEnv): string[] {
  const base = node.props?.colors?.length
    ? node.props.colors
    : [env.theme.primary, env.theme.accent, '#9C6DFF', '#3D8BFF', '#3DDC97', '#FF6B6B']
  return base.length ? base : ['#33E1ED']
}

/* ------------------------------------------------------------------ *
 * 拓扑图
 * ------------------------------------------------------------------ */

export interface TopoNode {
  id: string
  name?: string
  /** 归一化坐标 0~1 */
  x: number
  y: number
  /** 设备类型：core / server / db / cloud / ap，或自定义形状 circle / square / hex / diamond / cylinder */
  type?: string
  /** 显式形状（优先于 type） */
  shape?: string
  status?: string
  value?: string | number
  /** 自定义节点图片：/api/assets/… 或网络地址，设置后按图片画 */
  image?: string
  /** 节点相对大小，默认 1 */
  size?: number
  /** 覆盖状态颜色 */
  color?: string
  /** 标签位置 */
  labelPos?: 'bottom' | 'top' | 'left' | 'right' | 'inside' | 'none'
}

export interface TopoLink {
  from: string
  to: string
  status?: string
  label?: string
  /** 覆盖连线颜色 */
  color?: string
  /** 覆盖线宽 */
  width?: number
  /** 实线 / 虚线（默认虚线，告警与故障强制实线） */
  dash?: 'solid' | 'dashed'
  /** 末端箭头 */
  arrow?: boolean
  /** 是否走流动光点 */
  animated?: boolean
}

/** 网络设备的小图标，统一按 s 半径绘制在 (cx, cy) */
function drawDeviceGlyph(
  ctx: CanvasRenderingContext2D,
  type: string | undefined,
  cx: number,
  cy: number,
  s: number,
  color: string
): void {
  ctx.save()
  ctx.strokeStyle = color
  ctx.fillStyle = withAlpha(color, 0.16)
  ctx.lineWidth = Math.max(1.2, s * 0.09)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'

  switch (type) {
    case 'server': {
      const w = s * 1.45
      const h = s * 1.7
      roundRectPath(ctx, cx - w / 2, cy - h / 2, w, h, s * 0.16)
      ctx.fill()
      ctx.stroke()
      ctx.beginPath()
      for (let i = 0; i < 3; i++) {
        const y = cy - h / 4 + (i * h) / 3
        ctx.moveTo(cx - w / 2 + s * 0.22, y)
        ctx.lineTo(cx + w / 2 - s * 0.22, y)
      }
      ctx.stroke()
      break
    }
    case 'db': {
      const w = s * 1.4
      const h = s * 1.7
      ctx.beginPath()
      ctx.ellipse(cx, cy - h / 2 + s * 0.3, w / 2, s * 0.32, 0, 0, Math.PI * 2)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(cx - w / 2, cy - h / 2 + s * 0.3)
      ctx.lineTo(cx - w / 2, cy + h / 2 - s * 0.3)
      ctx.moveTo(cx + w / 2, cy - h / 2 + s * 0.3)
      ctx.lineTo(cx + w / 2, cy + h / 2 - s * 0.3)
      ctx.stroke()
      ctx.beginPath()
      ctx.ellipse(cx, cy + h / 2 - s * 0.3, w / 2, s * 0.32, 0, 0, Math.PI)
      ctx.stroke()
      break
    }
    case 'cloud': {
      ctx.beginPath()
      ctx.arc(cx - s * 0.42, cy + s * 0.05, s * 0.42, Math.PI * 0.5, Math.PI * 1.5)
      ctx.arc(cx - s * 0.02, cy - s * 0.28, s * 0.42, Math.PI, Math.PI * 1.85)
      ctx.arc(cx + s * 0.42, cy - s * 0.02, s * 0.4, Math.PI * 1.35, Math.PI * 0.2)
      ctx.arc(cx, cy + s * 0.42, s * 0.42, -Math.PI * 0.15, Math.PI * 0.85)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      break
    }
    case 'ap': {
      ctx.beginPath()
      ctx.arc(cx, cy + s * 0.35, s * 0.22, 0, Math.PI * 2)
      ctx.fillStyle = color
      ctx.fill()
      for (let i = 1; i <= 2; i++) {
        ctx.beginPath()
        ctx.arc(cx, cy + s * 0.35, s * 0.32 * i + s * 0.12, -Math.PI * 0.78, -Math.PI * 0.22)
        ctx.stroke()
      }
      break
    }
    case 'square': {
      const w = s * 1.5
      roundRectPath(ctx, cx - w / 2, cy - w / 2, w, w, s * 0.2)
      ctx.fill()
      ctx.stroke()
      break
    }
    case 'diamond': {
      const d = s * 1.15
      ctx.beginPath()
      ctx.moveTo(cx, cy - d)
      ctx.lineTo(cx + d, cy)
      ctx.lineTo(cx, cy + d)
      ctx.lineTo(cx - d, cy)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      break
    }
    case 'hex': {
      ctx.beginPath()
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i - Math.PI / 2
        const px = cx + Math.cos(a) * s * 0.95
        const py = cy + Math.sin(a) * s * 0.95
        i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)
      }
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      break
    }
    case 'core': {
      // 六边形：核心设备
      ctx.beginPath()
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i - Math.PI / 2
        const px = cx + Math.cos(a) * s * 0.92
        const py = cy + Math.sin(a) * s * 0.92
        i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)
      }
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(cx, cy, s * 0.28, 0, Math.PI * 2)
      ctx.stroke()
      break
    }
    default: {
      ctx.beginPath()
      ctx.arc(cx, cy, s * 0.72, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(cx, cy, s * 0.3, 0, Math.PI * 2)
      ctx.fillStyle = color
      ctx.fill()
    }
  }
  ctx.restore()
}

export function drawTopology(ctx: CanvasRenderingContext2D, node: SceneNode, env: RenderEnv) {
  const { w, h } = node
  const p = node.props || {}
  drawPanelBackground(ctx, node, w, h)

  const nodes: TopoNode[] = Array.isArray(p.nodes) ? p.nodes : []
  if (!nodes.length) return drawEmptyState(ctx, w, h, env)

  let links: TopoLink[] = Array.isArray(p.links) ? p.links : []
  const statusOverrides = new Map<string, string>()

  // 数据集：rows { from, to, status } 驱动连线；或 { node, status } 驱动节点状态
  const frame = resolveFrame(node, env)
  if (frame?.rows?.length) {
    const keys = new Set(frame.columns.map((c) => c.key))
    if (keys.has('from') && keys.has('to')) {
      links = frame.rows.map((r) => ({
        from: String(r.from ?? ''),
        to: String(r.to ?? ''),
        status: r.status != null ? String(r.status) : undefined,
        label: r.label != null ? String(r.label) : undefined,
      }))
    } else if (keys.has('node') && keys.has('status')) {
      for (const r of frame.rows) {
        statusOverrides.set(String(r.node ?? ''), String(r.status ?? ''))
      }
    }
  }

  const pad = Math.max(18, Math.min(w, h) * 0.08)
  const innerW = w - pad * 2
  const innerH = h - pad * 2 - 6
  const radius = Math.max(8, Math.min(p.nodeSize ?? 16, Math.min(innerW, innerH) / 6))
  const intro = easeOutCubic(introProgress(node, env, 900))
  const lineWidth = p.lineWidth ?? 1.4

  const pos = new Map<string, { x: number; y: number; item: TopoNode }>()
  for (const n of nodes) {
    pos.set(n.id, {
      x: pad + clamp(n.x ?? 0.5, 0, 1) * innerW,
      y: pad + clamp(n.y ?? 0.5, 0, 1) * innerH,
      item: n,
    })
  }

  /* ---- 连线 ---- */
  ctx.save()
  ctx.lineCap = 'round'
  links.forEach((link, i) => {
    const a = pos.get(link.from)
    const b = pos.get(link.to)
    if (!a || !b) return
    const color = link.color || statusColor(link.status)
    const width = link.width ?? lineWidth
    const dx = b.x - a.x
    const dy = b.y - a.y
    const len = Math.hypot(dx, dy) || 1
    const ux = dx / len
    const uy = dy / len
    const aR = radius * clamp(a.item.size ?? 1, 0.35, 4)
    const bR = radius * clamp(b.item.size ?? 1, 0.35, 4)
    const start = { x: a.x + ux * aR, y: a.y + uy * aR }
    const end = { x: b.x - ux * (bR + 4), y: b.y - uy * (bR + 4) }
    const mx = (start.x + end.x) / 2
    const my = (start.y + end.y) / 2
    // 垂直于连线的轻微弧线，多条线叠在一起时不会糊成一条
    const ctrlX = mx - (end.y - start.y) * 0.14
    const ctrlY = my + (end.x - start.x) * 0.14

    const t = clamp(intro * 1.4 - i * 0.02, 0, 1)
    const solid = (link.dash ?? p.dash) === 'solid' || link.status === 'error' || link.status === 'warn'

    ctx.save()
    ctx.globalAlpha *= clamp(t, 0, 1)
    ctx.strokeStyle = withAlpha(color, solid ? 0.85 : 0.38)
    ctx.lineWidth = solid ? width + 0.6 : width
    if (!solid) {
      ctx.setLineDash([6, 6])
      ctx.lineDashOffset = -(env.t / 46) % 12
    }
    ctx.beginPath()
    ctx.moveTo(start.x, start.y)
    ctx.quadraticCurveTo(ctrlX, ctrlY, end.x, end.y)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.lineDashOffset = 0

    // 末端箭头
    if (link.arrow ?? p.arrow) {
      const ang = Math.atan2(end.y - ctrlY, end.x - ctrlX)
      const h = 5 + width * 2
      ctx.beginPath()
      ctx.moveTo(end.x, end.y)
      ctx.lineTo(end.x - Math.cos(ang - 0.45) * h, end.y - Math.sin(ang - 0.45) * h)
      ctx.lineTo(end.x - Math.cos(ang + 0.45) * h, end.y - Math.sin(ang + 0.45) * h)
      ctx.closePath()
      ctx.fillStyle = color
      ctx.fill()
    }

    // 流动光点
    if (link.animated !== false && p.pulse !== false && t > 0.35) {
      const phase = (((env.t / 2000 + i * 0.23) % 1) + 1) % 1
      const mt = 1 - phase
      const px = mt * mt * start.x + 2 * mt * phase * ctrlX + phase * phase * end.x
      const py = mt * mt * start.y + 2 * mt * phase * ctrlY + phase * phase * end.y
      ctx.beginPath()
      ctx.arc(px, py, Math.max(1.6, radius * 0.16), 0, Math.PI * 2)
      ctx.fillStyle = color
      ctx.shadowColor = withAlpha(color, 0.9)
      ctx.shadowBlur = 10
      ctx.fill()
      ctx.shadowBlur = 0
    }

    if (link.label) {
      const lx = 0.25 * start.x + 0.5 * ctrlX + 0.25 * end.x
      const ly = 0.25 * start.y + 0.5 * ctrlY + 0.25 * end.y
      ctx.font = `500 10px ${ZH_FONT}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = withAlpha(env.theme.text, 0.6)
      ctx.fillText(truncate(ctx, String(link.label), 100, ctx.font), lx, ly)
    }
    ctx.restore()
  })
  ctx.restore()

  /* ---- 节点 ---- */
  nodes.forEach((n, i) => {
    const pt = pos.get(n.id)
    if (!pt) return
    const status = normalizeStatus(statusOverrides.get(n.id) || n.status)
    const color = n.color || statusColor(status)
    const scale = clamp(n.size ?? 1, 0.35, 4)
    const appear = easeOutCubic(clamp((intro - i * 0.03) / 0.7, 0, 1))
    if (appear <= 0.01) return
    const r = radius * scale * (0.6 + 0.4 * appear)
    const img = n.image ? env.image.get(n.image) : null

    ctx.save()
    ctx.globalAlpha *= appear

    if (img) {
      // 自定义图片节点：按比例 contain 绘制
      const box = r * 2.7
      const ratio = img.width && img.height ? img.width / img.height : 1
      const iw = ratio > 1 ? box : box * ratio
      const ih = ratio > 1 ? box / ratio : box
      ctx.save()
      ctx.shadowColor = withAlpha(color, 0.4)
      ctx.shadowBlur = 12
      ctx.drawImage(img, pt.x - iw / 2, pt.y - ih / 2, iw, ih)
      ctx.restore()
      if (status === 'error' || status === 'warn') {
        const pulse = 0.5 + 0.5 * Math.sin(env.t / 320 + i)
        ctx.beginPath()
        ctx.arc(pt.x, pt.y, Math.max(iw, ih) * 0.55 + 2 + pulse * 3, 0, Math.PI * 2)
        ctx.strokeStyle = withAlpha(color, 0.5 * (1 - pulse))
        ctx.lineWidth = 1.5
        ctx.stroke()
      }
    } else {
      // 外光晕
      const glow = ctx.createRadialGradient(pt.x, pt.y, r * 0.2, pt.x, pt.y, r * 1.9)
      glow.addColorStop(0, withAlpha(color, 0.36 * appear))
      glow.addColorStop(1, withAlpha(color, 0))
      ctx.fillStyle = glow
      ctx.beginPath()
      ctx.arc(pt.x, pt.y, r * 1.9, 0, Math.PI * 2)
      ctx.fill()

      // 底盘
      ctx.beginPath()
      ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(8,18,34,0.92)'
      ctx.fill()
      ctx.strokeStyle = withAlpha(color, 0.65)
      ctx.lineWidth = 1.2
      ctx.stroke()

      // 故障节点缓慢呼吸
      if ((status === 'error' || status === 'warn') && p.pulse !== false) {
        const pulse = 0.5 + 0.5 * Math.sin(env.t / 320 + i)
        ctx.beginPath()
        ctx.arc(pt.x, pt.y, r + 3 + pulse * 3, 0, Math.PI * 2)
        ctx.strokeStyle = withAlpha(color, 0.45 * (1 - pulse))
        ctx.lineWidth = 1.5
        ctx.stroke()
      }

      drawDeviceGlyph(ctx, n.shape || n.type, pt.x, pt.y, r * 0.86, withAlpha(color, 0.95))
    }
    ctx.restore()

    /* 标签：支持上/下/左/右/居中，图片节点常用「居中」或「下方」 */
    const labelPos = n.labelPos || p.labelPos || 'bottom'
    if (p.showLabels !== false && labelPos !== 'none') {
      const labelSize = Math.max(9, Math.round(Math.min(r, radius * 1.8) * 0.62))
      const valueSize = Math.max(9, Math.round(labelSize * 0.85))
      const label = String(n.name ?? n.id)
      const valueText = n.value != null ? String(n.value) : ''
      ctx.save()
      ctx.font = `500 ${labelSize}px ${ZH_FONT}`
      const nameW = measureWidth(ctx, label, ctx.font)
      ctx.font = `600 ${valueSize}px ${NUM_FONT}`
      const valueW = valueText ? measureWidth(ctx, valueText, ctx.font) : 0

      if (labelPos === 'inside') {
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.font = `600 ${labelSize}px ${ZH_FONT}`
        ctx.fillStyle = withAlpha(env.theme.text, 0.96)
        ctx.shadowColor = 'rgba(0,0,0,0.85)'
        ctx.shadowBlur = 5
        ctx.fillText(label, pt.x, pt.y + (valueText ? -labelSize * 0.55 : 0))
        if (valueText) {
          ctx.font = `600 ${valueSize}px ${NUM_FONT}`
          ctx.fillStyle = withAlpha(color, 0.95)
          ctx.fillText(valueText, pt.x, pt.y + labelSize * 0.55)
        }
      } else {
        const boxW = Math.max(nameW, valueW) + 12
        const boxH = labelSize + (valueText ? valueSize + 5 : 0) + 4
        let bx = pt.x - boxW / 2
        let by = pt.y + r + 4
        if (labelPos === 'top') by = pt.y - r - boxH - 4
        else if (labelPos === 'left') {
          bx = pt.x - r - boxW - 6
          by = pt.y - boxH / 2
        } else if (labelPos === 'right') {
          bx = pt.x + r + 6
          by = pt.y - boxH / 2
        }
        roundRectPath(ctx, bx, by, boxW, boxH, 3)
        ctx.fillStyle = 'rgba(4,10,20,0.62)'
        ctx.fill()
        ctx.textAlign = 'center'
        ctx.textBaseline = 'top'
        ctx.font = `500 ${labelSize}px ${ZH_FONT}`
        ctx.fillStyle = withAlpha(env.theme.text, 0.92)
        ctx.fillText(label, bx + boxW / 2, by + 2)
        if (valueText) {
          ctx.font = `600 ${valueSize}px ${NUM_FONT}`
          ctx.fillStyle = withAlpha(color, 0.95)
          ctx.fillText(valueText, bx + boxW / 2, by + 2 + labelSize + 3)
        }
      }
      ctx.restore()
    }
  })

  /* ---- 图例 ---- */
  if (p.showLegend !== false) {
    const used = Array.from(
      new Set(nodes.map((n) => normalizeStatus(statusOverrides.get(n.id) || n.status)))
    )
    ctx.save()
    ctx.font = `500 10px ${ZH_FONT}`
    ctx.textBaseline = 'middle'
    let lx = pad
    const ly = h - 12
    for (const s of used) {
      const c = statusColor(s)
      ctx.beginPath()
      ctx.arc(lx + 3, ly, 3, 0, Math.PI * 2)
      ctx.fillStyle = c
      ctx.fill()
      ctx.fillStyle = withAlpha(env.theme.text, 0.55)
      ctx.fillText(STATUS_TEXT[s] ?? s, lx + 10, ly)
      lx += 14 + measureWidth(ctx, STATUS_TEXT[s] ?? s, ctx.font)
    }
    ctx.restore()
  }
}

/* ------------------------------------------------------------------ *
 * 漏斗图
 * ------------------------------------------------------------------ */

export function drawFunnel(ctx: CanvasRenderingContext2D, node: SceneNode, env: RenderEnv) {
  const { w, h } = node
  const p = node.props || {}
  drawPanelBackground(ctx, node, w, h)

  const frame = resolveFrame(node, env)
  let items: { name: string; value: number }[] = []
  if (frame?.rows?.length) {
    const nameKey = firstStringCol(frame, p.nameField)
    const valKey = firstNumberCol(frame, p.valueField)
    items = frame.rows.map((r) => ({ name: String(r[nameKey] ?? ''), value: Math.max(0, safeNum(r[valKey])) }))
  } else if (Array.isArray(p.items)) {
    items = p.items.map((it: any) => ({ name: String(it.name ?? ''), value: Math.max(0, safeNum(it.value)) }))
  }
  if (!items.length) return drawEmptyState(ctx, w, h, env)
  if (p.sort !== false) items = [...items].sort((a, b) => b.value - a.value)

  const n = items.length
  const colors = colorsOf(node, env)
  const intro = easeOutCubic(introProgress(node, env, 900))
  const padX = p.padding ?? 22
  const top = p.offsetTop ?? 8
  const gap = p.gap ?? 4
  const inside = p.labelPosition === 'inside' || w < 260
  const labelW = inside ? 0 : Math.min(Math.max(92, w * 0.34), 200)
  const availH = h - top - 10 - gap * (n - 1)
  const rowH = Math.max(14, availH / n)
  const cw = Math.max(50, w - padX * 2 - labelW)
  const cx = padX + cw / 2
  const maxV = Math.max(...items.map((i) => i.value), 1)
  const minRatio = p.minRatio ?? 0.16
  const valueRight = w - padX + 2

  ctx.save()
  ctx.textBaseline = 'middle'

  for (let i = 0; i < items.length; i++) {
    const it = items[i]
    const y = top + i * (rowH + gap)
    const tTop = clamp(it.value / maxV, 0, 1)
    const nextV = items[i + 1]?.value ?? it.value * 0.55
    const tBot = clamp(nextV / maxV, 0, 1)
    const halfTop = Math.max(2, (cw / 2) * (minRatio + (1 - minRatio) * tTop) * intro)
    const halfBot = Math.max(2, (cw / 2) * (minRatio + (1 - minRatio) * tBot) * intro)
    const color = colors[i % colors.length]

    // 梯形
    ctx.beginPath()
    ctx.moveTo(cx - halfTop, y)
    ctx.lineTo(cx + halfTop, y)
    ctx.lineTo(cx + halfBot, y + rowH)
    ctx.lineTo(cx - halfBot, y + rowH)
    ctx.closePath()
    const g = ctx.createLinearGradient(cx - halfTop, y, cx + halfTop, y + rowH)
    g.addColorStop(0, withAlpha(color, 0.9))
    g.addColorStop(0.55, withAlpha(color, 0.55))
    g.addColorStop(1, withAlpha(color, 0.3))
    ctx.fillStyle = g
    ctx.shadowColor = withAlpha(color, 0.35)
    ctx.shadowBlur = 12
    ctx.fill()
    ctx.shadowBlur = 0
    ctx.strokeStyle = withAlpha(color, 0.85)
    ctx.lineWidth = 1
    ctx.stroke()

    const pct = ((it.value / maxV) * 100).toFixed(p.showPercentDecimals ?? 1)
    const valueText = `${formatNumber(it.value, p.decimals ?? 0)}${p.showPercent !== false ? ` · ${pct}%` : ''}`

    if (inside) {
      // 窄的时候只放名称，数值放不下就省略
      const nameSize = Math.min(12, Math.max(9, rowH * 0.42))
      ctx.font = `600 ${nameSize}px ${ZH_FONT}`
      ctx.textAlign = 'center'
      ctx.fillStyle = 'rgba(240,250,255,0.95)'
      const room = halfBot * 2 - 12
      if (room > 20) ctx.fillText(truncate(ctx, it.name, room, ctx.font), cx, y + rowH / 2)
      continue
    }

    // 右侧标签列：名称左对齐 + 数值右对齐，中间拉一条引导线
    const mid = (halfTop + halfBot) / 2
    const lineX = cx + mid + 4
    ctx.strokeStyle = withAlpha(color, 0.5)
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(cx + mid, y + rowH / 2)
    ctx.lineTo(lineX + 6, y + rowH / 2)
    ctx.stroke()

    const nameSize = Math.min(12, Math.max(9, Math.min(rowH * 0.5, 12)))
    ctx.font = `600 ${nameSize}px ${ZH_FONT}`
    ctx.textAlign = 'left'
    ctx.fillStyle = withAlpha(env.theme.text, 0.88)
    ctx.font = `600 ${nameSize}px ${NUM_FONT}`
    const valueW = measureWidth(ctx, valueText, ctx.font) + 6
    const nameAvail = labelW - (lineX - cx - mid) - valueW - 4
    ctx.font = `600 ${nameSize}px ${ZH_FONT}`
    if (nameAvail > 18) {
      ctx.fillText(truncate(ctx, it.name, nameAvail, ctx.font), lineX + 8, y + rowH / 2)
    }

    ctx.textAlign = 'right'
    ctx.font = `600 ${nameSize}px ${NUM_FONT}`
    ctx.fillStyle = withAlpha(env.theme.text, 0.72)
    ctx.fillText(valueText, valueRight, y + rowH / 2)
  }
  ctx.restore()
}

/* ------------------------------------------------------------------ *
 * 水波球
 * ------------------------------------------------------------------ */

export function drawLiquid(ctx: CanvasRenderingContext2D, node: SceneNode, env: RenderEnv) {
  const { w, h } = node
  const p = node.props || {}
  drawPanelBackground(ctx, node, w, h)

  let value = safeNum(p.value, 0)
  const frame = resolveFrame(node, env)
  if (frame?.rows?.length) {
    const key = firstNumberCol(frame, p.valueField)
    if (key) value = safeNum(frame.rows[0][key])
  }
  const min = safeNum(p.min, 0)
  const max = safeNum(p.max, 100) || 100
  const ratio = clamp((value - min) / (max - min || 1), 0, 1)
  const intro = easeOutCubic(introProgress(node, env, 1000))
  const shown = ratio * intro

  const size = Math.min(w, h)
  const cx = w / 2
  const cy = h / 2
  const color = p.color || env.theme.primary
  const r = Math.max(12, size / 2 - Math.max(8, size * 0.06))

  // 外圈
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, r + 4, 0, Math.PI * 2)
  ctx.strokeStyle = withAlpha(color, 0.18)
  ctx.lineWidth = 3
  ctx.stroke()

  // 进度弧
  ctx.beginPath()
  ctx.arc(cx, cy, r + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * shown)
  ctx.strokeStyle = withAlpha(color, 0.9)
  ctx.lineWidth = 3
  ctx.lineCap = 'round'
  ctx.shadowColor = withAlpha(color, 0.7)
  ctx.shadowBlur = 12
  ctx.stroke()
  ctx.shadowBlur = 0
  ctx.restore()

  // 球内底色
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  const bg = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.1, cx, cy, r)
  bg.addColorStop(0, 'rgba(24,58,96,0.85)')
  bg.addColorStop(1, 'rgba(6,16,32,0.95)')
  ctx.fillStyle = bg
  ctx.fill()

  // 水体（裁剪在球内）
  ctx.clip()
  const level = cy + r - 2 * r * shown
  const amp = Math.max(2, r * 0.055)
  const waves = Math.max(1, Math.min(3, p.waves ?? 2))
  for (let k = 0; k < waves; k++) {
    const phase = (env.t / (k ? 900 : 1300)) * (k % 2 ? -1 : 1) + k * 1.7
    ctx.beginPath()
    ctx.moveTo(cx - r, cy + r)
    ctx.lineTo(cx - r, level)
    const steps = 40
    for (let i = 0; i <= steps; i++) {
      const x = cx - r + (2 * r * i) / steps
      const y = level + Math.sin(((x - cx) / r) * Math.PI * 2 * (k ? 1.6 : 1.1) + phase) * amp * (k ? 0.7 : 1)
      ctx.lineTo(x, y)
    }
    ctx.lineTo(cx + r, cy + r)
    ctx.closePath()
    const fill = ctx.createLinearGradient(0, level, 0, cy + r)
    fill.addColorStop(0, withAlpha(color, k ? 0.35 : 0.75))
    fill.addColorStop(1, withAlpha(color, k ? 0.6 : 0.95))
    ctx.fillStyle = fill
    ctx.fill()
  }
  ctx.restore()

  // 球体高光
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  const hl = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.45, 0, cx - r * 0.35, cy - r * 0.45, r * 0.9)
  hl.addColorStop(0, 'rgba(255,255,255,0.18)')
  hl.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = hl
  ctx.fill()
  ctx.strokeStyle = withAlpha(color, 0.35)
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.restore()

  // 中间数字
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const pct = p.showPercent === false ? formatNumber(value, p.decimals ?? 0) : `${(ratio * 100).toFixed(p.decimals ?? 0)}%`
  const fs = Math.max(12, Math.min(r * 0.52, 46))
  ctx.font = `700 ${fs}px ${NUM_FONT}`
  ctx.fillStyle = '#F2FBFF'
  ctx.shadowColor = withAlpha(color, 0.75)
  ctx.shadowBlur = 14
  ctx.fillText(pct, cx, cy - (p.label ? fs * 0.24 : 0))
  ctx.shadowBlur = 0
  if (p.label) {
    ctx.font = `500 ${Math.max(9, Math.min(r * 0.17, 13))}px ${ZH_FONT}`
    ctx.fillStyle = withAlpha(env.theme.text, 0.6)
    ctx.fillText(p.label, cx, cy + fs * 0.52)
  }
  ctx.restore()
}

/* ------------------------------------------------------------------ *
 * 翻牌数字
 * ------------------------------------------------------------------ */

export function drawFlipNumber(ctx: CanvasRenderingContext2D, node: SceneNode, env: RenderEnv) {
  const { w, h } = node
  const p = node.props || {}
  drawPanelBackground(ctx, node, w, h)

  let value = safeNum(p.value, 0)
  const frame = resolveFrame(node, env)
  if (frame?.rows?.length) {
    const key = firstNumberCol(frame, p.valueField)
    if (key) value = safeNum(frame.rows[0][key])
  }

  const text = formatNumber(value, p.decimals ?? 0)
  const chars = text.split('')
  const prefix = String(p.prefix ?? '')
  const suffix = String(p.suffix ?? '')
  const labelH = p.label ? Math.min(20, h * 0.22) : 0
  const intro = easeOutCubic(introProgress(node, env, 800))

  const cardH = Math.max(18, Math.min(h - labelH - 8, p.cardSize ?? h * 0.62))
  const cardW = cardH * 0.68
  const gap = Math.max(2, cardH * 0.07)
  const sepW = cardW * 0.34

  const widths = chars.map((c) => (c === ',' ? sepW : cardW))
  let totalW = widths.reduce((a, b) => a + b, 0) + gap * (chars.length - 1)
  ctx.save()
  ctx.font = `600 ${Math.max(10, cardH * 0.5)}px ${ZH_FONT}`
  if (prefix) totalW += measureWidth(ctx, prefix, ctx.font) + gap
  if (suffix) totalW += measureWidth(ctx, suffix, ctx.font) + gap
  ctx.restore()

  const scale = Math.min(1, (w - 12) / Math.max(1, totalW))
  const ch = cardH * scale
  const cw = cardW * scale
  const g = gap * scale
  const sw = sepW * scale
  let x = (w - totalW * scale) / 2
  const top = (h - labelH - ch) / 2
  const color = p.color || env.theme.primary

  ctx.save()
  ctx.textBaseline = 'middle'

  if (prefix) {
    ctx.font = `600 ${Math.max(10, ch * 0.46)}px ${ZH_FONT}`
    ctx.textAlign = 'left'
    ctx.fillStyle = withAlpha(env.theme.text, 0.65)
    ctx.fillText(prefix, x, top + ch / 2)
    x += measureWidth(ctx, prefix, ctx.font) + g
  }

  for (let i = 0; i < chars.length; i++) {
    const c = chars[i]
    const cwI = c === ',' ? sw : cw
    if (c === ',') {
      ctx.beginPath()
      ctx.arc(x + cwI / 2, top + ch * 0.72, Math.max(1.6, ch * 0.06), 0, Math.PI * 2)
      ctx.fillStyle = withAlpha(env.theme.text, 0.45)
      ctx.fill()
      x += cwI + g
      continue
    }

    const appear = easeOutCubic(clamp(intro * 1.5 - i * 0.06, 0, 1))
    ctx.save()
    ctx.globalAlpha *= appear
    const cardGrad = ctx.createLinearGradient(0, top, 0, top + ch)
    cardGrad.addColorStop(0, 'rgba(28,58,98,0.95)')
    cardGrad.addColorStop(0.5, 'rgba(12,26,48,0.98)')
    cardGrad.addColorStop(0.51, 'rgba(9,20,38,0.98)')
    cardGrad.addColorStop(1, 'rgba(16,36,66,0.95)')
    roundRectPath(ctx, x, top, cw, ch, Math.max(2, ch * 0.1))
    ctx.fillStyle = cardGrad
    ctx.fill()
    ctx.strokeStyle = withAlpha(color, 0.28)
    ctx.lineWidth = 1
    ctx.stroke()

    // 中间翻牌缝
    ctx.beginPath()
    ctx.moveTo(x + 1, top + ch / 2)
    ctx.lineTo(x + cw - 1, top + ch / 2)
    ctx.strokeStyle = 'rgba(0,0,0,0.55)'
    ctx.stroke()

    ctx.textAlign = 'center'
    ctx.font = `700 ${ch * 0.66}px ${NUM_FONT}`
    ctx.fillStyle = withAlpha(p.color || env.theme.text, 0.98)
    ctx.shadowColor = withAlpha(color, 0.55)
    ctx.shadowBlur = 10
    ctx.fillText(c, x + cw / 2, top + ch / 2 + ch * 0.03)
    ctx.restore()
    x += cwI + g
  }

  if (suffix) {
    ctx.textAlign = 'left'
    ctx.font = `600 ${Math.max(10, ch * 0.46)}px ${ZH_FONT}`
    ctx.fillStyle = withAlpha(env.theme.text, 0.65)
    ctx.fillText(suffix, x, top + ch / 2)
  }

  if (p.label) {
    ctx.textAlign = 'center'
    ctx.font = `500 ${Math.max(9, Math.min(12, cardH * 0.22))}px ${ZH_FONT}`
    ctx.fillStyle = withAlpha(env.theme.text, 0.55)
    ctx.fillText(p.label, w / 2, h - labelH / 2 - 2)
  }
  ctx.restore()
}

function measureTextWidth(ctx: CanvasRenderingContext2D, text: string, size: number): number {
  ctx.save()
  ctx.font = `600 ${size}px ${ZH_FONT}`
  const w = measureWidth(ctx, text, ctx.font)
  ctx.restore()
  return w
}

/* ------------------------------------------------------------------ *
 * 散点图（气泡）
 * ------------------------------------------------------------------ */

export function drawScatter(ctx: CanvasRenderingContext2D, node: SceneNode, env: RenderEnv) {
  const { w, h } = node
  const p = node.props || {}
  drawPanelBackground(ctx, node, w, h)
  const frame = resolveFrame(node, env)
  if (!frame?.rows?.length) return drawEmptyState(ctx, w, h, env)

  const xKey = firstNumberCol(frame, p.xField)
  const yKey = firstNumberCol(frame, p.yField, [xKey])
  if (!xKey || !yKey) return drawEmptyState(ctx, w, h, env)
  const sizeKey = p.sizeField || ''
  const catKey = p.categoryField || ''
  const catOrder = catKey ? Array.from(new Set(frame.rows.map((r) => String(r[catKey] ?? '')))) : []
  const colors = colorsOf(node, env)
  const intro = easeOutCubic(introProgress(node, env, 900))

  const padL = 36
  const padR = 12
  const padT = 12
  const padB = 22
  const plotW = Math.max(10, w - padL - padR)
  const plotH = Math.max(10, h - padT - padB)

  const xs = frame.rows.map((r) => safeNum(r[xKey]))
  const ys = frame.rows.map((r) => safeNum(r[yKey]))
  const sizes = sizeKey ? frame.rows.map((r) => safeNum(r[sizeKey])) : []
  const maxSize = Math.max(1, ...sizes)
  let x0 = Math.min(...xs)
  let x1 = Math.max(...xs)
  let y0 = Math.min(...ys)
  let y1 = Math.max(...ys)
  if (x0 === x1) {
    x0 -= 1
    x1 += 1
  }
  if (y0 === y1) {
    y0 -= 1
    y1 += 1
  }
  const padX = (x1 - x0) * 0.08
  const padY = (y1 - y0) * 0.1
  x0 -= padX
  x1 += padX
  y0 -= padY
  y1 += padY

  const xt = niceTicks(x0, x1, 5)
  const yt = niceTicks(y0, y1, 4)
  const sx = (v: number) => padL + ((v - x0) / (x1 - x0 || 1)) * plotW
  const sy = (v: number) => padT + plotH - ((v - y0) / (y1 - y0 || 1)) * plotH

  ctx.save()
  // 网格 + 轴
  ctx.font = `400 9px ${NUM_FONT}`
  ctx.textBaseline = 'middle'
  if (p.showGrid !== false) {
    ctx.strokeStyle = 'rgba(120,170,220,0.12)'
    ctx.lineWidth = 1
    for (const t of yt) {
      const y = sy(t)
      ctx.beginPath()
      ctx.moveTo(padL, y)
      ctx.lineTo(w - padR, y)
      ctx.stroke()
    }
    for (const t of xt) {
      const x = sx(t)
      ctx.beginPath()
      ctx.moveTo(x, padT)
      ctx.lineTo(x, padT + plotH)
      ctx.stroke()
    }
  }
  if (p.showAxis !== false) {
    ctx.fillStyle = 'rgba(150,190,225,0.5)'
    ctx.textAlign = 'right'
    for (const t of yt) ctx.fillText(formatNumber(t, 0), padL - 6, sy(t))
    ctx.textAlign = 'center'
    for (const t of xt) ctx.fillText(formatNumber(t, 0), sx(t), padT + plotH + 12)
  }

  // 点
  const baseR = Math.max(3, p.dotSize ?? 6)
  frame.rows.forEach((r, i) => {
    const px = sx(safeNum(r[xKey]))
    const py = sy(safeNum(r[yKey]))
    const rr = (sizeKey ? baseR * (0.6 + (safeNum(r[sizeKey]) / maxSize) * 1.9) : baseR) * (0.5 + 0.5 * intro)
    let colorIdx = i
    if (catKey) {
      const cat = String(r[catKey] ?? '')
      const at = catOrder.indexOf(cat)
      colorIdx = at >= 0 ? at : i
    }
    const color = colors[colorIdx % colors.length]
    ctx.beginPath()
    ctx.arc(px, py, rr, 0, Math.PI * 2)
    ctx.fillStyle = withAlpha(color, p.opacity ?? 0.75)
    ctx.fill()
    ctx.strokeStyle = withAlpha(color, 0.95)
    ctx.lineWidth = 1
    ctx.stroke()
  })

  // 分类图例
  if (catKey && p.showLegend !== false) {
    const cats = Array.from(new Set(frame.rows.map((r) => String(r[catKey] ?? '')))).slice(0, 6)
    ctx.font = `500 10px ${ZH_FONT}`
    ctx.textAlign = 'left'
    let lx = padL
    const ly = h - 9
    cats.forEach((c, i) => {
      const color = colors[i % colors.length]
      ctx.beginPath()
      ctx.arc(lx + 3, ly, 3, 0, Math.PI * 2)
      ctx.fillStyle = color
      ctx.fill()
      ctx.fillStyle = withAlpha(env.theme.text, 0.6)
      ctx.fillText(truncate(ctx, c, 60, ctx.font), lx + 9, ly)
      lx += 9 + measureWidth(ctx, c, ctx.font) + 12
    })
  }
  ctx.restore()
}

/* ------------------------------------------------------------------ *
 * 词云
 * ------------------------------------------------------------------ */

interface CloudWord {
  text: string
  size: number
  color: string
  x: number
  y: number
  w: number
  h: number
}

const cloudCache = new Map<string, CloudWord[]>()

export function drawWordCloud(ctx: CanvasRenderingContext2D, node: SceneNode, env: RenderEnv) {
  const { w, h } = node
  const p = node.props || {}
  drawPanelBackground(ctx, node, w, h)

  const frame = resolveFrame(node, env)
  let items: { name: string; value: number }[] = []
  if (frame?.rows?.length) {
    const nameKey = firstStringCol(frame, p.nameField)
    const valKey = firstNumberCol(frame, p.valueField)
    items = frame.rows.map((r) => ({ name: String(r[nameKey] ?? ''), value: Math.max(1, safeNum(r[valKey], 1)) }))
  } else if (Array.isArray(p.words)) {
    items = p.words.map((it: any) => ({ name: String(it.name ?? ''), value: Math.max(1, safeNum(it.value, 1)) }))
  }
  if (!items.length) return drawEmptyState(ctx, w, h, env)

  const maxWords = Math.max(4, Math.min(48, p.maxWords ?? 24))
  items = [...items].sort((a, b) => b.value - a.value).slice(0, maxWords)
  const minSize = Math.max(10, p.minSize ?? 12)
  const maxSize = Math.max(minSize + 4, p.maxSize ?? Math.min(46, h * 0.28))
  const colors = colorsOf(node, env)
  const vMin = Math.min(...items.map((i) => i.value))
  const vMax = Math.max(...items.map((i) => i.value), vMin + 1)

  const signature = `${node.id}|${Math.round(w)}x${Math.round(h)}|${minSize}|${maxSize}|${items.map((i) => `${i.name}:${i.value}`).join(',')}`
  let layout = cloudCache.get(signature)
  if (!layout) {
    layout = layoutWordCloud(ctx, items, w, h, minSize, maxSize, colors, vMin, vMax)
    if (cloudCache.size > 40) cloudCache.clear()
    cloudCache.set(signature, layout)
  }

  const intro = easeOutCubic(introProgress(node, env, 700))
  ctx.save()
  ctx.globalAlpha *= intro
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const word of layout) {
    ctx.font = `600 ${word.size}px ${ZH_FONT}`
    ctx.fillStyle = word.color
    ctx.shadowColor = withAlpha(word.color, 0.55)
    ctx.shadowBlur = 8
    ctx.fillText(word.text, word.x + word.w / 2, word.y + word.h / 2)
  }
  ctx.restore()
}

function layoutWordCloud(
  ctx: CanvasRenderingContext2D,
  items: { name: string; value: number }[],
  w: number,
  h: number,
  minSize: number,
  maxSize: number,
  colors: string[],
  vMin: number,
  vMax: number
): CloudWord[] {
  const cx = w / 2
  const cy = h / 2
  const placed: CloudWord[] = []
  const boxes: { x: number; y: number; w: number; h: number }[] = []
  const pad = 8

  const hits = (box: { x: number; y: number; w: number; h: number }) => {
    if (box.x < pad || box.y < pad || box.x + box.w > w - pad || box.y + box.h > h - pad) return true
    for (const b of boxes) {
      if (box.x < b.x + b.w && box.x + box.w > b.x && box.y < b.y + b.h && box.y + box.h > b.y) return true
    }
    return false
  }

  items.forEach((item, idx) => {
    const ratio = (item.value - vMin) / (vMax - vMin || 1)
    const size = Math.round(minSize + (maxSize - minSize) * Math.pow(ratio, 0.72))
    const font = `600 ${size}px ${ZH_FONT}`
    ctx.save()
    ctx.font = font
    const tw = measureWidth(ctx, item.name, font)
    ctx.restore()
    const th = size * 1.16

    // 螺旋找空位
    let angle = idx * 0.9
    let radius = 0
    const stepH = tw + 10
    const stepV = th + 6
    let box = { x: cx - tw / 2, y: cy - th / 2, w: tw, h: th }
    let ok = false
    for (let guard = 0; guard < 2400; guard++) {
      box = { x: cx + Math.cos(angle) * radius - tw / 2, y: cy + Math.sin(angle) * radius * 0.72 - th / 2, w: tw, h: th }
      if (!hits(box)) {
        ok = true
        break
      }
      angle += 0.55
      radius += Math.max(2.4, Math.min(stepH, 34) * 0.09 + 1.2)
      if (radius > Math.max(w, h)) break
    }
    if (!ok) return
    boxes.push(box)
    placed.push({
      text: item.name,
      size,
      color: colors[idx % colors.length],
      x: box.x,
      y: box.y,
      w: tw,
      h: th,
    })
  })
  return placed
}

/* ------------------------------------------------------------------ *
 * 状态灯
 * ------------------------------------------------------------------ */

export function drawStatusLight(ctx: CanvasRenderingContext2D, node: SceneNode, env: RenderEnv) {
  const { w, h } = node
  const p = node.props || {}
  drawPanelBackground(ctx, node, w, h)

  const frame = resolveFrame(node, env)
  let items: { name: string; status: string; value?: string }[] = []
  if (frame?.rows?.length) {
    const nameKey = firstStringCol(frame, p.nameField)
    // 状态字段只在数据里存在时才算数，否则一律按正常处理
    const statusKey =
      p.statusField && frame.columns.some((c) => c.key === p.statusField) ? p.statusField : ''
    const valueKey = p.valueField && frame.columns.some((c) => c.key === p.valueField) ? p.valueField : ''
    items = frame.rows.map((r) => ({
      name: String(r[nameKey] ?? ''),
      status: normalizeStatus(r[statusKey]),
      value: valueKey && r[valueKey] != null ? String(r[valueKey]) : undefined,
    }))
  } else if (Array.isArray(p.items)) {
    items = p.items.map((it: any) => ({
      name: String(it.name ?? ''),
      status: normalizeStatus(it.status),
      value: it.value != null ? String(it.value) : undefined,
    }))
  }
  if (!items.length) return drawEmptyState(ctx, w, h, env)

  const cols = Math.max(1, Math.min(4, p.columns ?? 1))
  const rows = Math.ceil(items.length / cols)
  const padX = 12
  const padY = 8
  const cellW = (w - padX * 2) / cols
  const cellH = Math.min(p.rowHeight ?? 30, (h - padY * 2) / Math.max(rows, 1))
  const dotR = Math.max(3, Math.min(p.dotSize ?? 5, cellH * 0.22))
  const intro = easeOutCubic(introProgress(node, env, 700))

  ctx.save()
  ctx.textBaseline = 'middle'
  items.forEach((it, i) => {
    const col = i % cols
    const row = Math.floor(i / cols)
    const x = padX + col * cellW
    const y = padY + row * cellH + cellH / 2
    const color = statusColor(it.status)
    const appear = easeOutCubic(clamp(intro * 1.4 - i * 0.04, 0, 1))
    ctx.globalAlpha = appear

    // 灯
    const blink = (it.status === 'error' || it.status === 'warn') && p.blink !== false
    const pulse = blink ? 0.55 + 0.45 * Math.sin(env.t / 260 + i * 0.9) : 1
    const halo = ctx.createRadialGradient(x + dotR + 2, y, 0, x + dotR + 2, y, dotR * 3.4)
    halo.addColorStop(0, withAlpha(color, 0.55 * pulse))
    halo.addColorStop(1, withAlpha(color, 0))
    ctx.fillStyle = halo
    ctx.beginPath()
    ctx.arc(x + dotR + 2, y, dotR * 3.4, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    ctx.arc(x + dotR + 2, y, dotR, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()

    // 名称
    const left = x + dotR * 2 + 12
    const statusText = STATUS_TEXT[it.status] ?? it.status
    ctx.font = `500 ${Math.max(9, Math.min(12, cellH * 0.36))}px ${ZH_FONT}`
    const statusW = measureWidth(ctx, statusText, ctx.font) + 8
    const nameMax = cellW - (left - x) - statusW - 14
    ctx.textAlign = 'left'
    ctx.fillStyle = withAlpha(env.theme.text, 0.82)
    ctx.fillText(truncate(ctx, it.name, Math.max(20, nameMax), ctx.font), left, y)

    // 右侧：状态文字（有数值时显示数值 + 状态）
    ctx.textAlign = 'right'
    ctx.font = `600 ${Math.max(9, Math.min(12, cellH * 0.34))}px ${ZH_FONT}`
    ctx.fillStyle = color
    const rightText = it.value ? `${it.value} · ${statusText}` : statusText
    ctx.fillText(rightText, x + cellW - 4, y)

    ctx.globalAlpha = 1
  })
  ctx.restore()
}


/* ------------------------------------------------------------------ *
 * 2D 场景组件：整块引入一个本地 2D 场景（scenes2d），按框缩放后整体绘制
 * ------------------------------------------------------------------ */

export function drawScene2d(ctx: CanvasRenderingContext2D, node: SceneNode, env: RenderEnv) {
  const { w, h } = node
  const p = node.props || {}
  const scene: ScreenDoc | null = p.scene || null
  const p2 = introProgress(node, env, 500)
  ctx.globalAlpha *= p2

  ctx.save()
  roundRectPath(ctx, 0, 0, w, h, node.style.radius)
  ctx.clip()

  if (!scene) {
    ctx.strokeStyle = 'rgba(90,140,200,0.45)'
    ctx.setLineDash([5, 5])
    ctx.strokeRect(0.5, 0.5, w - 1, h - 1)
    ctx.setLineDash([])
    drawPlaceholder(ctx, w, h, '未选择 2D 场景')
    ctx.restore()
    return
  }

  const sw = Math.max(1, scene.width)
  const sh = Math.max(1, scene.height)
  const k = p.fit === 'cover' ? Math.max(w / sw, h / sh) : Math.min(w / sw, h / sh)
  const dx = (w - sw * k) / 2
  const dy = (h - sh * k) / 2

  // 场景底色（颜色 / 渐变 / 背景图）
  const sceneBg = scene.background as any
  if (sceneBg) {
    ctx.save()
    ctx.translate(dx, dy)
    ctx.scale(k, k)
    if (sceneBg.type === 'image' && sceneBg.src) {
      const img = env.image.get(sceneBg.src)
      if (img) {
        const iw = img.naturalWidth || sw
        const ih = img.naturalHeight || sh
        const cover = Math.max(sw / iw, sh / ih)
        ctx.drawImage(img, (sw - iw * cover) / 2, (sh - ih * cover) / 2, iw * cover, ih * cover)
      }
    } else if (sceneBg.type === 'solid' || sceneBg.type === 'linear' || sceneBg.type === 'radial') {
      const bg = paintToStyle(ctx, sceneBg, sw, sh)
      if (bg) {
        ctx.fillStyle = bg
        ctx.fillRect(0, 0, sw, sh)
      }
    }
    ctx.restore()
  }

  ctx.translate(dx, dy)
  ctx.scale(k, k)
  for (const layer of scene.layers || []) {
    if (layer.visible === false) continue
    ctx.save()
    ctx.globalAlpha *= layer.opacity ?? 1
    for (const child of layer.nodes || []) {
      if (child.kind === 'scene2d') continue // 防递归
      renderNode(ctx, child, env)
    }
    ctx.restore()
  }
  ctx.restore()
}

function drawPlaceholder(ctx: CanvasRenderingContext2D, w: number, h: number, text: string) {
  ctx.save()
  ctx.fillStyle = 'rgba(130,170,210,0.65)'
  ctx.font = '13px "PingFang SC", system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, w / 2, h / 2)
  ctx.restore()
}
