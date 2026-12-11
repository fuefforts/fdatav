import { db } from './db.js'
import { writeAssetFile } from './assets.js'

/**
 * le5le 模板（/api/data/v/get 的返回）→ 本项目的 SceneDoc。
 *
 * 只做「能稳住」的映射：
 *   image / text / line(折线) / 矩形类形状 / combine(展开)
 * 其余不认识的元素跳过并计数，不硬塞。
 * 图片会下载进本地 assets（失败则保留外链），保证导入后不依赖对方站点。
 */

const uid = (p) => `${p}_${Math.random().toString(36).slice(2, 10)}`

function num(v, d = 0) {
  const n = typeof v === 'number' ? v : parseFloat(String(v))
  return Number.isFinite(n) ? n : d
}

function truthy(v) {
  return v === true || v === 'True' || v === 'true' || v === 1 || v === '1'
}

function str(v, d = '') {
  return v == null ? d : String(v)
}

/** le5le 有些字段是单引号 Python 风格的数组字符串 */
function jsonList(v) {
  if (Array.isArray(v)) return v
  if (!v) return []
  const s = String(v).trim()
  if (!s || s === '[]' || s === 'False' || s === 'None') return []
  try {
    return JSON.parse(s.replace(/'/g, '"'))
  } catch {
    return []
  }
}

/** CSS 颜色 / 渐变 → 我们的 Paint */
function parsePaint(value) {
  const s = str(value).trim()
  if (!s || s === 'none' || s === 'transparent') return { type: 'none' }
  if (/^rgba?\(\s*255\s*,\s*255\s*,\s*255\s*,\s*0(?:\.0+)?\s*\)$/i.test(s)) return { type: 'none' }
  if (/^#(?:[0-9a-f]{3,4}){1,2}$/i.test(s) && s.length === 5) return { type: 'none' } // #fff0 之类
  if (/^linear-gradient/i.test(s)) {
    const m = /linear-gradient\(\s*([-\d.]+)deg\s*,\s*(.+)\)\s*$/i.exec(s)
    if (m) {
      const angle = num(m[1], 90)
      const parts = m[2].split(/,(?![^()]*\))/)
      const stops = []
      for (const part of parts) {
        const mm = /^\s*(.+?)\s+([\d.]+)%\s*$/.exec(part)
        if (mm) stops.push({ offset: Math.max(0, Math.min(1, num(mm[2]) / 100)), color: mm[1].trim() })
        else if (part.trim()) stops.push({ offset: stops.length ? 1 : 0, color: part.trim() })
      }
      if (stops.length >= 2) return { type: 'linear', angle, stops }
      if (stops.length === 1) return { type: 'solid', color: stops[0].color }
    }
  }
  return { type: 'solid', color: s }
}

const ASSET_CDN_BASE = process.env.LE5LE_CDN || 'https://assets.le5lecdn.com'

/** 2D 场景里的图片常写成 /png/xxx.svg 这种相对路径，按 le5le 的 CDN 补全 */
function absImage(u) {
  const s = str(u).trim()
  if (!s) return ''
  if (/^https?:/i.test(s)) return s
  if (s.startsWith('//')) return `https:${s}`
  if (s.startsWith('/')) return `${ASSET_CDN_BASE}${s}`
  return s
}

const IMAGE_CACHE_TTL = 60 * 60 * 1000

/** 把远程图下载进本地 assets，失败就沿用外链 */
async function localizeImage(url, cache) {
  const u = str(url).trim()
  if (!u) return ''
  if (!/^https?:/i.test(u)) return u
  if (cache.has(u)) return cache.get(u)

  const existed = await db.prepare(`SELECT id FROM assets WHERE source = ? LIMIT 1`).get(u)
  if (existed?.id) {
    const local = `/api/assets/${existed.id}`
    cache.set(u, local)
    return local
  }

  try {
    const resp = await fetch(u, { signal: AbortSignal.timeout(15000) })
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
    const mime = (resp.headers.get('content-type') || 'image/png').split(';')[0].trim() || 'image/png'
    if (!/^image\//.test(mime)) throw new Error('not image')
    const buf = Buffer.from(await resp.arrayBuffer())
    if (!buf.length || buf.length > 12 * 1024 * 1024) throw new Error('bad size')
    const id = `as_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
    let name = 'image'
    try {
      name = decodeURIComponent(u.split('?')[0].split('/').pop() || 'image').slice(0, 80)
    } catch {
      /* 名字解析失败就用默认名 */
    }
    const file = writeAssetFile(id, mime, buf, name)
    await db.prepare(
      `INSERT INTO assets (id, name, mime, data, source, path, size, created_at) VALUES (?,?,?,?,?,?,?,?)`
    ).run(id, name, mime, '', u, file, buf.length, new Date().toISOString())
    const local = `/api/assets/${id}`
    cache.set(u, local)
    return local
  } catch {
    cache.set(u, u)
    return u
  }
}

async function mapLimited(list, limit, fn) {
  const out = new Array(list.length)
  let i = 0
  const workers = Array.from({ length: Math.min(limit, list.length) }, async () => {
    while (i < list.length) {
      const idx = i++
      out[idx] = await fn(list[idx], idx)
    }
  })
  await Promise.all(workers)
  return out
}

/**
 * 把内容等比缩放到画布内并居中，元素字号/描边一起缩放。
 * 返回缩放比（1 表示本来就已经铺满，没动）。
 */
function fitToCanvas(layers, width, height, margin = 16) {
  const nodes = layers.flatMap((l) => l.nodes)
  if (!nodes.length) return 1
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const n of nodes) {
    minX = Math.min(minX, n.x)
    minY = Math.min(minY, n.y)
    maxX = Math.max(maxX, n.x + n.w)
    maxY = Math.max(maxY, n.y + n.h)
  }
  const bw = Math.max(1, maxX - minX)
  const bh = Math.max(1, maxY - minY)
  const availW = Math.max(1, width - margin * 2)
  const availH = Math.max(1, height - margin * 2)
  const scale = Math.min(availW / bw, availH / bh)
  if (!Number.isFinite(scale) || scale <= 0) return 1
  // 已经基本铺满就别动，避免无意义的取整抖动
  if (Math.abs(scale - 1) < 0.01 && Math.abs(minX) < 2 && Math.abs(minY) < 2) return 1
  const offX = (width - bw * scale) / 2
  const offY = (height - bh * scale) / 2
  for (const n of nodes) {
    n.x = Math.round((n.x - minX) * scale + offX)
    n.y = Math.round((n.y - minY) * scale + offY)
    n.w = Math.max(1, Math.round(n.w * scale))
    n.h = Math.max(1, Math.round(n.h * scale))
    if (n.kind === 'text' && n.props) {
      n.props.fontSize = Math.max(8, Math.round((Number(n.props.fontSize) || 14) * scale))
    }
    if (n.style && Number(n.style.strokeWidth) > 0) {
      n.style.strokeWidth = Math.max(0.5, Math.round(Number(n.style.strokeWidth) * scale * 10) / 10)
    }
    if (n.props && Number(n.props.arrowSize) > 0) {
      n.props.arrowSize = Math.max(4, Math.round(Number(n.props.arrowSize) * scale))
    }
    if (n.props && Number(n.props.flowWidth) > 0) {
      n.props.flowWidth = Math.max(0.5, Math.round(Number(n.props.flowWidth) * scale * 10) / 10)
    }
    if (n.props && Number(n.props.dotSize) > 0) {
      n.props.dotSize = Math.max(2, Math.round(Number(n.props.dotSize) * scale))
    }
    if (n.props && Number(n.props.customSize) > 0) {
      n.props.customSize = Math.max(8, Math.round(Number(n.props.customSize) * scale))
    }
  }
  return Math.round(scale * 100) / 100
}

function jsonParse(s) {
  try {
    return JSON.parse(String(s).replace(/'/g, '"'))
  } catch {
    return {}
  }
}

function round2(v) {
  return Math.round(Number(v) * 100) / 100
}

/** 读本地 2D 场景转换好的文档（优先用 scenes2d.doc 缓存） */
async function loadLocalSceneDoc(id) {
  try {
    const row = await db.prepare(`SELECT doc, name FROM scenes2d WHERE id = ?`).get(id)
    if (!row) return null
    if (row.doc) {
      try {
        return { doc: JSON.parse(row.doc), name: row.name }
      } catch {
        /* 缓存坏了重新转 */
      }
    }
    const raw = await loadLocalScene(id)
    if (!raw) return null
    const { doc } = await convertTemplate(raw, { embedDepth: 1 })
    try {
      await db.prepare(`UPDATE scenes2d SET doc = ? WHERE id = ?`).run(JSON.stringify(doc), id)
    } catch {
      /* 缓存写失败不影响转换 */
    }
    return { doc, name: row.name }
  } catch {
    return null
  }
}

/** 读本地 2D 场景（iframe 里的场景引用） */
async function loadLocalScene(id) {
  try {
    const row = await db.prepare(`SELECT raw FROM scenes2d WHERE id = ?`).get(id)
    return row ? JSON.parse(row.raw) : null
  } catch {
    return null
  }
}

/** 粗估文本宽度：CJK 按 1 个字宽，其余按 0.56 字宽 */
function estimateTextWidth(text, fontSize) {
  let w = 0
  for (const ch of String(text)) {
    w += /[\u2e80-\u9fff\uff00-\uffef\u3000-\u303f]/.test(ch) ? fontSize : fontSize * 0.56
  }
  return Math.ceil(w)
}

/** 线条颜色：2D 场景里常把 color 设成全透明，真正的颜色在 borderColor / strokeStyle 上 */
function transparentColor(c) {
  const s = str(c).trim()
  if (!s) return true
  if (/^#(?:[0-9a-f]{3,4}){1,2}$/i.test(s)) {
    const hex = s.slice(1)
    if (hex.length === 4) return hex[3].toLowerCase() === '0' // #RGBA，A=0
    if (hex.length === 8) return hex.slice(6).toLowerCase() === '00'
    return false
  }
  if (/^rgba\(/i.test(s)) {
    const a = s.match(/,\s*([\d.]+)\s*\)$/)
    return a ? Number(a[1]) === 0 : false
  }
  return false
}

function lineColor(pen) {
  for (const c of [pen.color, pen.strokeStyle, pen.borderColor]) {
    if (!transparentColor(c)) return str(c)
  }
  return 'rgba(79,197,250,0.85)'
}

const SHAPE_NAMES = new Set(['square', 'rectangle', 'circle', 'switch', 'tank', 'triangle', 'diamond', 'pentagon', 'star'])

/**
 * 转换入口：raw 是 /api/data/v/get 的返回
 */
export async function convertTemplate(raw, opts = {}) {
  const data = raw?.data || {}
  const width = Math.max(320, Math.round(num(data.width, 1920)))
  const height = Math.max(240, Math.round(num(data.height, 1080)))
  // le5le 的内容坐标系不一定从 (0,0) 开始，origin 才是页面左上角
  const originX = num(data.origin?.x, 0)
  const originY = num(data.origin?.y, 0)
  // le5le 的 x/y/width/height 是「画布坐标 × data.scale」（画布按 60% 缩放绘制的设计稿），
  // 而 fontSize / lineWidth 已经是画布像素，不跟着缩放。这里只把几何量还原回画布坐标。
  const coordK = 1 / (Math.abs(num(data.scale, 1)) || 1)
  const pens = (Array.isArray(data.pens) ? data.pens : []).filter((p) => p && p.id)
  const byId = new Map(pens.map((p) => [p.id, p]))
  const imageCache = new Map()

  const stats = { pens: pens.length, image: 0, text: 0, line: 0, shape: 0, skipped: 0, imagesLocalized: 0 }

  // 收集需要本地化的图片（先并发下载，后面同步组装）
  const urls = new Set()
  for (const p of pens) if (p.image) urls.add(absImage(p.image))
  for (const p of pens) {
    // 线条「自定义动画」用的图片
    for (const u of jsonList(p.lineAnimateImages)) if (u) urls.add(absImage(u))
  }
  if (data.bkImage) urls.add(absImage(data.bkImage))
  await mapLimited([...urls].filter(Boolean), 4, async (u) => {
    const local = await localizeImage(u, imageCache)
    if (local !== u) stats.imagesLocalized += 1
  })

  const layerIndex = (pen) => {
    const v = num(pen.canvasLayer, 0)
    if (v === 2) return 0
    if (v === 4) return 2
    return 1
  }
  const layers = [
    { id: uid('layer'), name: '背景层', visible: true, locked: false, opacity: 1, blend: 'source-over', description: '来自模板的底层图形', nodes: [] },
    { id: uid('layer'), name: '内容层', visible: true, locked: false, opacity: 1, blend: 'source-over', description: '设备图、文本与形状', nodes: [] },
    { id: uid('layer'), name: '前景层', visible: true, locked: false, opacity: 1, blend: 'source-over', description: '来自模板的上层元素', nodes: [] },
  ]

  const topPens = pens.filter((p) => !p.parentId)
  topPens.sort((a, b) => layerIndex(a) - layerIndex(b))

  const push = (pen, node) => {
    layers[layerIndex(pen)].nodes.push(node)
  }

  async function emit(pen, box) {
    const name = str(pen.name)
    const common = {
      id: uid('n'),
      name: str(pen.text).slice(0, 24) || str(pen.description) || name || '元素',
      x: Math.round(box.x),
      y: Math.round(box.y),
      w: Math.max(1, Math.round(box.w)),
      h: Math.max(1, Math.round(box.h)),
      rotation: Math.round(num(pen.rotate)) % 360,
      opacity: Math.max(0, Math.min(1, num(pen.globalAlpha, 1))),
      visible: pen.visible == null ? true : truthy(pen.visible),
      locked: false,
      animation: { enter: 'fade', loop: 'none', duration: 600, delay: 0 },
    }

    // iframe：常见于「大屏里嵌一个 2D 场景」，能定位到本地场景就直接把它的元素搬进来
    if (name === 'iframe') {
      const url = str(pen.iframe)
      const m = /view\.le5le\.com\/2d\/\?id=([A-Za-z0-9_-]+)/.exec(url)
      if (m && !opts?.embedDepth) {
        const sceneDoc = await loadLocalSceneDoc(m[1])
        if (sceneDoc) {
          // 作为一个「2D 场景」组件整体嵌入（内部元素按框缩放，可在编辑器里换场景）
          push(pen, {
            ...common,
            name: sceneDoc.name || '2D 场景',
            kind: 'scene2d',
            style: { fill: { type: 'none' }, stroke: { type: 'none' }, strokeWidth: 0, dash: [], radius: 0, shadow: null, glow: null },
            props: { sceneId: m[1], sceneName: sceneDoc.name || '', scene: sceneDoc.doc, fit: 'contain' },
            data: { mode: 'static', refreshMs: 0 },
          })
          stats.embedded = (stats.embedded || 0) + 1
          return
        }
        const sceneRaw = await loadLocalScene(m[1])
        if (sceneRaw) {
          const sub = await convertTemplate(sceneRaw, { embedDepth: 1 })
          const subDoc = sub.doc
          const sx = common.w / Math.max(1, subDoc.width)
          const sy = common.h / Math.max(1, subDoc.height)
          // 底层先铺一个底色
          const bg = subDoc.background
          if (bg?.type === 'solid') {
            push(pen, {
              ...common,
              kind: 'rect',
              style: { fill: { type: 'solid', color: bg.color }, stroke: { type: 'none' }, strokeWidth: 0, dash: [], radius: 0, shadow: null, glow: null },
              props: {},
              data: { mode: 'static', refreshMs: 0 },
            })
            stats.shape += 1
          }
          const k = Math.min(sx, sy)
          for (const subLayer of subDoc.layers) {
            for (const sn of subLayer.nodes) {
              const props = { ...(sn.props || {}) }
              // 字号/行高/线宽也要跟着缩，不然嵌进来的文字会比原图大一圈
              if (Number(props.fontSize) > 0) props.fontSize = Math.max(6, Math.round(Number(props.fontSize) * k))
              if (Number(props.lineHeight) > 0) props.lineHeight = Math.max(6, Math.round(Number(props.lineHeight) * k))
              if (Number(props.flowWidth) > 0) props.flowWidth = Math.max(0.5, Number(props.flowWidth) * k)
              if (Number(props.customSize) > 0) props.customSize = Math.max(6, Math.round(Number(props.customSize) * k))
              if (Number(props.arrowSize) > 0) props.arrowSize = Math.max(3, Math.round(Number(props.arrowSize) * k))
              const style = { ...(sn.style || {}) }
              if (Number(style.strokeWidth) > 0) style.strokeWidth = Math.max(0.4, Number(style.strokeWidth) * k)
              push(pen, {
                ...sn,
                props,
                style,
                id: `n_emb_${sn.id}`,
                x: Math.round(common.x + sn.x * sx),
                y: Math.round(common.y + sn.y * sy),
                w: Math.max(1, Math.round(sn.w * sx)),
                h: Math.max(1, Math.round(sn.h * sy)),
              })
            }
          }
          stats.embedded = (stats.embedded || 0) + 1
          return
        }
      }
      stats.skipped += 1
      return
    }

    // echarts 图表：把数据抽成我们柱状/折线/饼图节点的静态数据
    if (name === 'echarts') {
      const cfg = typeof pen.echarts === 'string' ? jsonParse(pen.echarts) : pen.echarts || {}
      const option = cfg.option || cfg
      const series = Array.isArray(option.series) ? option.series[0] : null
      const type = str(series?.type) || 'bar'
      const rawData = Array.isArray(series?.data) ? series.data : []
      const values = rawData.map((d) => (typeof d === 'number' ? d : num(d?.value, 0)))
      const xData = Array.isArray(option.xAxis?.data) ? option.xAxis.data : null
      const cats = xData && xData.length === values.length ? xData.map((c) => String(c)) : values.map((_, i) => String(i + 1))
      const stop = series?.itemStyle?.color?.colorStops
      const color = (Array.isArray(stop) && stop.length ? str(stop[stop.length - 1].color) : '') || str(option.color?.[0]) || '#33E1ED'
      if (values.length) {
        const kind = type === 'line' ? 'lineChart' : type === 'pie' ? 'pieChart' : 'barChart'
        push(pen, {
          ...common,
          kind,
          style: { fill: { type: 'none' }, stroke: { type: 'none' }, strokeWidth: 1, dash: [], radius: 0, shadow: null, glow: null },
          props: {
            staticRows: cats.map((c, i) => ({ label: c, value: round2(values[i]) })),
            categoryField: 'label',
            valueFields: ['value'],
            colors: [color],
          },
          data: { mode: 'static', refreshMs: 0 },
        })
        stats.chart = (stats.chart || 0) + 1
        return
      }
      stats.skipped += 1
      return
    }

    // 图片元素（含组合里的设备图）
    if (pen.image) {
      const abs = absImage(pen.image)
      const src = imageCache.get(abs) || abs
      // 圆角（le5le 的 borderRadius 是相对短边的比例）
      const rRatio = num(pen.borderRadius, 0)
      const imgRadius = rRatio > 0 ? Math.round(Math.min(common.w, common.h) * Math.min(1, rRatio)) : 0
      push(pen, {
        ...common,
        kind: 'image',
        style: { fill: { type: 'none' }, stroke: { type: 'none' }, strokeWidth: 1, dash: [], radius: imgRadius, shadow: null, glow: null },
        props: { src, fit: 'contain' },
        data: { mode: 'static', refreshMs: 0 },
      })
      stats.image += 1
      return
    }

    // 形状（矩形/方块/开关/罐体…）
    if (SHAPE_NAMES.has(name) || parsePaint(pen.background).type !== 'none' || parsePaint(pen.gradientColors).type !== 'none') {
      const gradient = parsePaint(pen.gradientColors)
      const fill = gradient.type !== 'none' ? gradient : parsePaint(pen.background)
      const strokeColor = str(pen.color)
      const strokeW = num(pen.lineWidth, 0)
      // le5le 的 borderRadius 是相对短边的比例（0~1）
      const radiusRatio = num(pen.borderRadius, 0)
      const radius = name === 'circle' ? 999 : radiusRatio > 0 ? Math.round(Math.min(common.w, common.h) * Math.min(1, radiusRatio)) : 0
      push(pen, {
        ...common,
        kind: name === 'circle' ? 'ellipse' : 'rect',
        style: {
          fill,
          stroke: strokeColor && strokeW > 0 ? { type: 'solid', color: strokeColor } : { type: 'none' },
          strokeWidth: Math.max(0, strokeW),
          dash: [],
          radius,
          shadow: null,
          glow: null,
        },
        props: {},
        data: { mode: 'static', refreshMs: 0 },
      })
      stats.shape += 1
      // 形状里自带的文字（2D 场景里很常见：矩形 + 居中数值）
      const inner = str(pen.text).trim()
      if (inner) {
        push(pen, {
          ...common,
          name: inner.slice(0, 24),
          kind: 'text',
          style: { fill: { type: 'none' }, stroke: { type: 'none' }, strokeWidth: 1, dash: [], radius: 0, shadow: null, glow: null },
          props: (() => {
            const fs = Math.max(8, Math.round(num(pen.fontSize, 14)))
            const ra = str(pen.textAlign) || str(pen.align)
            return {
              text: inner,
              fontSize: fs,
              fontWeight: num(pen.fontWeight, 0) || (/bold/i.test(str(pen.fontWeight)) ? 700 : 400),
              color: str(pen.textColor) || str(pen.color) || '#DCE9F7',
              align: ['left', 'center', 'right'].includes(ra) ? ra : 'center',
              valign: 'middle',
              italic: /italic|oblique/i.test(str(pen.fontStyle)),
              lineHeight: Math.round(fs * (num(pen.lineHeight, 0) || 1.45)),
            }
          })(),
          data: { mode: 'static', refreshMs: 0 },
        })
      }
      return
    }


    // 文本
    if (name === 'text' || str(pen.text)) {
      const color = str(pen.textColor) || str(pen.color) || '#DCE9F7'
      // 大屏模板用 textAlign，2D 场景用 align，两个都认
      const rawAlign = str(pen.textAlign) || str(pen.align)
      const align = ['left', 'center', 'right'].includes(rawAlign) ? rawAlign : 'left'
      const text = str(pen.text)
      const fs = Math.max(8, Math.round(num(pen.fontSize, 14)))
      // le5le 文本默认不换行，按字数把盒子撑开，避免我们的换行把标签拆成两行
      // 字间距也算进去，不然加了 letterSpacing 的标题会被拆成两行
      const spacing = Math.max(0, num(pen.letterSpacing, 0))
      const spacingW = spacing * Math.max(0, [...text].length - 1)
      let fsFinal = fs
      if (truthy(pen.textAutoAdjust)) {
        // 官方开了自动调整字号：缩字号塞进原框，不要撑开盒子（否则会压到旁边的数字）
        const need = estimateTextWidth(text, fs) + spacingW
        if (need > common.w && common.w > 4) {
          fsFinal = Math.max(8, Math.floor((fs * common.w) / need))
        }
      } else {
        const needW = estimateTextWidth(text, fs) + Math.ceil(fs * 0.4) + spacingW
        if (needW > common.w) {
          const grow = needW - common.w
          if (align === 'center') common.x = Math.round(common.x - grow / 2)
          else if (align === 'right') common.x = Math.round(common.x - grow)
          common.w = Math.round(needW)
        }
      }
      const textBg = parsePaint(pen.textBackground)
      const bgOk = textBg.type === 'solid' && !transparentColor(textBg.color)
      const shadowColor = str(pen.shadowColor)
      const shadowBlur = num(pen.shadowBlur, 0)
      push(pen, {
        ...common,
        kind: 'text',
        style: {
          fill: bgOk ? textBg : { type: 'none' },
          stroke: { type: 'none' },
          strokeWidth: 1,
          dash: [],
          radius: 0,
          shadow: null,
          glow: shadowBlur > 0 && shadowColor ? { color: shadowColor, blur: shadowBlur } : null,
        },
        props: {
          text,
          fontSize: fsFinal,
          fontWeight: num(pen.fontWeight, 0) || (/bold/i.test(str(pen.fontWeight)) ? 700 : 400),
          color,
          align,
          // le5le 默认基线是 middle；只有显式 top/bottom 才改
          valign: str(pen.textBaseline) === 'top' ? 'top' : str(pen.textBaseline) === 'bottom' ? 'bottom' : 'middle',
          italic: /italic|oblique/i.test(str(pen.fontStyle)),
          letterSpacing: num(pen.letterSpacing, 0) || 0,
          lineHeight: Math.round(fsFinal * (num(pen.lineHeight, 0) || 1.45)),
          fontFamily: str(pen.fontFamily) || undefined,
        },
        data: { mode: 'static', refreshMs: 0 },
      })
      stats.text += 1
      return
    }

    // 折线 / 管路：anchors 是归一化折点
    if (name === 'line' || name === 'polyline' || name === 'curve' || str(pen.lineName)) {
      const ox = box.x
      const oy = box.y
      const ow = box.w
      const oh = box.h
      const anchors = jsonList(pen.anchors)
      let pts
      if (anchors.length >= 2) {
        pts = anchors.map((a) => ({ x: ox + num(a.x) * ow, y: oy + num(a.y) * oh }))
      } else if (pen.from && pen.to && !pen.parentId) {
        // 2D 场景的「连接线」只有 from/to 两个锚点（坐标相对 origin）
        pts = [
          { x: (num(pen.from.x) - originX) * coordK, y: (num(pen.from.y) - originY) * coordK },
          { x: (num(pen.to.x) - originX) * coordK, y: (num(pen.to.y) - originY) * coordK },
        ]
      } else {
        pts = [{ x: ox, y: oy }, { x: ox + ow, y: oy + oh }]
      }
      const xs = pts.map((p) => p.x)
      const ys = pts.map((p) => p.y)
      const minX = Math.min(...xs)
      const maxX = Math.max(...xs)
      const minY = Math.min(...ys)
      const maxY = Math.max(...ys)
      const bw = Math.max(1, maxX - minX)
      const bh = Math.max(1, maxY - minY)
      const borderW = num(pen.borderWidth, 0)
      // le5le 画线 = lineWidth 主线 + borderWidth 外框，总宽两者相加
      const lw = Math.max(1, borderW > 0 ? num(pen.lineWidth, 0) + borderW : num(pen.lineWidth, 2))
      const color = lineColor(pen)
      const animated =
        truthy(pen.animatePlay) ||
        jsonList(pen.animations).length > 0 ||
        num(pen.lineAnimateType, 0) > 0 ||
        !!str(pen.animateColor)
      // animateType 是新字段(字符串)，老数据用 lineAnimateType(0 Normal/1 Beads/2 Dot/3 Arrow/4 WaterDrop/5 Custom/6 Breath)
      const typeNames = { 0: 'normal', 1: 'beads', 2: 'dot', 3: 'arrow', 4: 'waterdrop', 5: 'custom', 6: 'breath' }
      const animateType = str(pen.animateType).toLowerCase() || typeNames[num(pen.lineAnimateType, 0)] || 'normal'
      const known = ['normal', 'beads', 'dot', 'arrow', 'waterdrop', 'breath', 'custom']
      let flow = animated ? (known.includes(animateType) ? animateType : 'normal') : undefined
      // 自定义动画：图片沿路径跑（图标/图元类型先按图片处理）
      const customImages = jsonList(pen.lineAnimateImages)
        .map((u) => absImage(u))
        .filter(Boolean)
      if (flow === 'custom' && !customImages.length) flow = 'normal'
      // 自定义虚线样式（animateLineDash 是相对 lineWidth 的倍数）
      const dashList = jsonList(pen.animateLineDash)
        .map((v) => num(v, 0))
        .filter((v) => v > 0)
      const flowColor = str(pen.animateColor) || color
      const flowWidth = Math.max(0.6, num(pen.animateLineWidth, 0) || num(pen.lineWidth, 2))
      const flowSpeed = Math.max(24, num(pen.animateSpan, 1) * 60)
      push(pen, {
        ...common,
        x: Math.round(minX),
        y: Math.round(minY),
        w: Math.round(bw),
        h: Math.round(bh),
        // 折线用多个归一化点，渲染成一条路径
        kind: 'line',
        style: {
          fill: { type: 'none' },
          stroke: { type: 'solid', color },
          strokeWidth: lw,
          dash: num(pen.dash, 0) > 0 ? [num(pen.dash, 0), Math.max(2, num(pen.dash, 0) * 0.7)] : [],
          radius: 0,
          shadow: null,
          glow: null,
        },
        props: {
          x1: 0,
          y1: 0.5,
          x2: 1,
          y2: 0.5,
          arrowEnd: false,
          arrowStart: false,
          arrowSize: 10,
          points: pts.map((p) => ({ x: (p.x - minX) / bw, y: (p.y - minY) / bh })),
          curve: str(pen.lineName) === 'curve',
          flow,
          flowColor,
          flowWidth,
          flowSpeed,
          flowBase: Math.max(1, num(pen.lineWidth, 2)),
          reverse: truthy(pen.animateReverse),
          dotSize: num(pen.animateDotSize, 0),
          interval: num(pen.animateInterval, 0) || 100,
          flowGlow: truthy(pen.animateShadow),
          flowDash: dashList.length ? dashList.map((v) => Math.max(1, v * Math.max(1, num(pen.lineWidth, 2)) / 5)) : undefined,
          customImages,
          customSize: num(pen.lineAnimateElementWidth, 0) || num(pen.lineAnimateElementHeight, 0) || 32,
        },
        data: { mode: 'static', refreshMs: 0 },
      })
      stats.line += 1
      return
    }

    stats.skipped += 1
  }

  // 组合：children 坐标是相对父级的 0~1 归一化
  async function walk(pen, box) {
    const name = str(pen.name)
    const children = jsonList(pen.children)
    if (name === 'combine' && children.length) {
      for (const kidId of children) {
        const kid = byId.get(String(kidId))
        if (!kid) continue
        await walk(kid, {
          x: box.x + num(kid.x) * box.w,
          y: box.y + num(kid.y) * box.h,
          w: num(kid.width) * box.w,
          h: num(kid.height) * box.h,
        })
      }
      return
    }
    await emit(pen, box)
  }

  for (const pen of topPens) {
    await walk(pen, {
      x: (num(pen.x) - originX) * coordK,
      y: (num(pen.y) - originY) * coordK,
      w: num(pen.width) * coordK,
      h: num(pen.height) * coordK,
    })
  }

  // 3) 裁掉页面外的元素（模板可能在很远的地方留着别的图元）
  const MARGIN = 80
  let cropped = 0
  for (const layer of layers) {
    const keep = layer.nodes.filter((n) => {
      const inside =
        n.x + n.w >= -MARGIN && n.x <= width + MARGIN && n.y + n.h >= -MARGIN && n.y <= height + MARGIN
      if (!inside) cropped += 1
      return inside
    })
    layer.nodes = keep
  }
  stats.cropped = cropped

  // 4) 内容铺满画布：按内容包围盒等比缩放并居中（模板原稿常常只占画面一角）
  stats.fitted = fitToCanvas(layers, width, height)

  // 画布背景
  let background = { type: 'solid', color: '#050B17' }
  if (data.bkImage) {
    background = { type: 'image', src: imageCache.get(absImage(data.bkImage)) || absImage(data.bkImage) }
  } else {
    const bg = parsePaint(data.background)
    if (bg.type === 'solid') background = bg
    else if (bg.type === 'linear') background = bg
  }

  const name = str(raw?.name) || '导入的模板'
  const doc = {
    id: 'pending',
    name,
    width,
    height,
    background,
    gridSize: 8,
    showGrid: false,
    theme: {
      primary: '#33E1ED',
      accent: '#FFB454',
      text: '#E8F6FF',
      subText: '#7C9BB8',
      grid: 'rgba(51,225,237,0.22)',
    },
    layers: layers.filter((l) => l.nodes.length > 0),
  }
  if (!doc.layers.length) doc.layers = [{ ...layers[1] }]
  // 兜底：n<1 时给个空的内容层
  stats.layers = doc.layers.length
  return { doc, stats }
}
