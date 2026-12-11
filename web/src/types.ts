/**
 * 场景文档类型系统 —— 整个编辑器的数据契约。
 *
 * 坐标体系:所有几何属性使用「设计稿逻辑像素」,原点在画布左上角。
 * 渲染顺序:layers[0] 先绘制(最底层) → 同层内 nodes[0] 先绘制(最底层)。
 */

export type ID = string

export interface Vec {
  x: number
  y: number
}

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/* ------------------------------------------------------------------ *
 * 颜色与填充
 * ------------------------------------------------------------------ */

export interface ColorStop {
  offset: number // 0 ~ 1
  color: string
}

export type Paint =
  | { type: 'none' }
  | { type: 'solid'; color: string }
  | { type: 'linear'; angle: number; stops: ColorStop[] }
  | { type: 'radial'; stops: ColorStop[] }

export interface Shadow {
  color: string
  blur: number
  offsetX: number
  offsetY: number
}

export interface Style {
  fill: Paint
  stroke: Paint
  strokeWidth: number
  dash: number[]
  /** 圆角,支持四角独立 */
  radius: number | [number, number, number, number]
  shadow: Shadow | null
  /** 科技感外发光 */
  glow: { color: string; blur: number } | null
}

/* ------------------------------------------------------------------ *
 * 节点
 * ------------------------------------------------------------------ */

/**
 * 自绘的基础图形 + 数据组件。
 * 所有渲染器均为 Canvas 2D 手写实现(见 web/src/engine/nodes)。
 */
export type NodeKind =
  | 'rect'
  | 'ellipse'
  | 'line'
  | 'text'
  | 'image'
  | 'group'
  | 'kpi'
  | 'barChart'
  | 'lineChart'
  | 'pieChart'
  | 'radarChart'
  | 'gauge'
  | 'table'
  | 'progress'
  | 'ticker'
  | 'clock'
  | 'deco'
  | 'topology'
  | 'funnel'
  | 'liquid'
  | 'flip'
  | 'scatter'
  | 'wordCloud'
  | 'statusLight'
  | 'scene2d'

export const SHAPE_KINDS: NodeKind[] = ['rect', 'ellipse', 'line', 'text', 'image', 'group']
export const WIDGET_KINDS: NodeKind[] = [
  'scene2d',
  'kpi',
  'barChart',
  'lineChart',
  'pieChart',
  'radarChart',
  'gauge',
  'table',
  'progress',
  'ticker',
  'clock',
  'deco',
  'topology',
  'funnel',
  'liquid',
  'flip',
  'scatter',
  'wordCloud',
  'statusLight',
]

export interface DataBinding {
  /** static: 使用 props.staticRows;dataset: 走后端数据集 */
  mode: 'static' | 'dataset'
  datasetId?: string
  /** 自动刷新间隔(毫秒),0 = 不刷新 */
  refreshMs: number
  /** 后端 SQL 参数替换,如 { region: 'east' } */
  params?: Record<string, string | number>
}

export interface NodeAnimation {
  /** 入场动画 */
  enter: 'none' | 'fade' | 'rise' | 'scale' | 'clip'
  /** 循环动画 */
  loop: 'none' | 'pulse' | 'float' | 'blink'
  /** 入场时长(毫秒) */
  duration: number
  /** 入场延迟(毫秒) */
  delay: number
}

export interface SceneNode {
  id: ID
  kind: NodeKind
  name: string
  x: number
  y: number
  w: number
  h: number
  /** 旋转角度(度),绕节点中心 */
  rotation: number
  opacity: number
  visible: boolean
  locked: boolean
  style: Style
  /** 组件专属配置,按 kind 解释 */
  props: Record<string, any>
  data?: DataBinding
  animation?: NodeAnimation
  /** 仅 group 使用,子节点坐标相对于 group 原点 */
  children?: SceneNode[]
}

/* ------------------------------------------------------------------ *
 * 图层
 * ------------------------------------------------------------------ */

export interface Layer {
  id: ID
  name: string
  visible: boolean
  locked: boolean
  opacity: number
  /** 混合模式,对应 canvas globalCompositeOperation */
  blend: string
  nodes: SceneNode[]
  /** 图层说明 / 编组用途 */
  description?: string
}

/* ------------------------------------------------------------------ *
 * 文档
 * ------------------------------------------------------------------ */

export type Background =
  | { type: 'solid'; color: string }
  | { type: 'linear'; angle: number; stops: ColorStop[] }
  | { type: 'image'; src: string; overlay?: string }

export interface ScreenDoc {
  id: ID
  name: string
  width: number
  height: number
  background: Background
  layers: Layer[]
  /** 网格吸附尺寸 */
  gridSize: number
  /** 是否显示网格 */
  showGrid: boolean
  /** 大屏公共配色,组件默认取用 */
  theme: {
    primary: string
    accent: string
    text: string
    subText: string
    grid: string
  }
  createdAt?: string
  updatedAt?: string
}

export interface ScreenMeta {
  id: ID
  name: string
  width: number
  height: number
  version: number
  thumbnail: string | null
  updatedAt: string
  createdAt: string
  layerCount: number
  nodeCount: number
}

/* ------------------------------------------------------------------ *
 * 数据
 * ------------------------------------------------------------------ */

export interface DataFrame {
  columns: { key: string; label: string; type: 'string' | 'number' }[]
  rows: Record<string, any>[]
  /** 数据来源描述,展示用 */
  source?: string
  fetchedAt?: number
}

export interface MarketItem {
  id: string
  name: string
  image: string
  category: string
  view: number
  star: number
  ownerName: string
  updatedAt: string
}

export interface LocalTemplateMeta {
  id: string
  name: string
  category: string
  image: string
  views: number
  stars: number
  owner: string
  width: number
  height: number
  nodes: number
  updatedAt: string
}

export interface Scene2dMeta {
  id: string
  name: string
  category: string
  preview: string
  views: number
  stars: number
  price: string
  owner: string
  width: number
  height: number
  nodes: number
  updatedAt: string
}

export interface MarketImportStatus {
  running: boolean
  scope: string | null
  phase: string
  done: number
  total: number
  added: number
  skipped: number
  errors: number
  bytes: number
  startedAt: number
  finishedAt: number
  lastError: string
}

export interface MarketImage {
  url: string
  name: string
  kind: string
  count: number
}

export interface MarketDetail {
  id: string
  name: string
  image: string
  width: number
  height: number
  updatedAt: string
  ownerName: string
  category: string
  stats: { pens: number; withImage: number; images: number }
  images: MarketImage[]
  cached?: boolean
}

export interface MarketIcon {
  id: string
  name: string
  fullname: string
  category: string
  svg: string
  image: string
}

export interface MarketIconCategory {
  key: string
  label: string
  count: number
}

export interface AssetMeta {
  id: string
  name: string
  mime: string
  size: number
  url: string
  /** 来源地址 / 图标来源，用于重复导入去重 */
  source?: string
  createdAt: string
}

export interface Dataset {
  id: ID
  name: string
  description: string
  type: 'sql' | 'sim'
  /** type = sql 时的只读 SQL */
  sql?: string
  /** type = sim 时的数据生成器配置 */
  sim?: SimConfig
  updatedAt?: string
}

export interface SimConfig {
  /** 系列名称列表 */
  series: string[]
  /** 每个系列的点数 */
  points: number
  min: number
  max: number
  /** 随机游走漂移系数 0~1 */
  drift: number
  /** 是否生成时间列 */
  timeAxis: boolean
  /** 时间步长(秒) */
  stepSeconds: number
}

/* ------------------------------------------------------------------ *
 * 选择与几何辅助
 * ------------------------------------------------------------------ */

export interface NodeRef {
  layerId: ID
  nodeId: ID
}

export interface HitResult extends NodeRef {
  node: SceneNode
  /** 命中路径(含 group 嵌套),最后一项是命中节点 */
  path: ID[]
}

export interface Guide {
  orientation: 'v' | 'h'
  position: number
  /** 吸附源说明 */
  from: 'artboard' | 'node' | 'grid'
}

/** 兼容别名:文档层统一叫 ScreenDoc,编辑器内部也常写作 SceneDoc */
export type SceneDoc = ScreenDoc

export function emptyStyle(): Style {
  return {
    fill: { type: 'none' },
    stroke: { type: 'none' },
    strokeWidth: 1,
    dash: [],
    radius: 0,
    shadow: null,
    glow: null,
  }
}

export function defaultTheme() {
  return {
    primary: '#33E1ED',
    accent: '#FFB454',
    text: '#E8F6FF',
    subText: '#7C9BB8',
    grid: 'rgba(51,225,237,0.22)',
  }
}

export function nodeBounds(n: SceneNode): Rect {
  return { x: n.x, y: n.y, w: n.w, h: n.h }
}
