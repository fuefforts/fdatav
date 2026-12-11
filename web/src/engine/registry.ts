import type { NodeKind, SceneNode, Style } from '../types'
import { emptyStyle } from '../types'
import type { RenderEnv } from './env'
import { drawEllipse, drawImageNode, drawLine, drawRect, drawTextNode } from './nodes/basic'
import { drawDeco } from './nodes/deco'
import { drawBarChart, drawLineChart, drawPieChart, drawRadarChart } from './nodes/charts'
import { drawClock, drawGauge, drawKpi, drawProgress, drawTable, drawTicker } from './nodes/widgets'
import {
  drawFlipNumber,
  drawFunnel,
  drawLiquid,
  drawScatter,
  drawScene2d, drawStatusLight,
  drawTopology,
  drawWordCloud,
} from './nodes/extra'

export type NodeRenderer = (ctx: CanvasRenderingContext2D, node: SceneNode, env: RenderEnv) => void

export const RENDERERS: Record<string, NodeRenderer> = {
  rect: drawRect,
  ellipse: drawEllipse,
  line: drawLine,
  text: drawTextNode,
  image: drawImageNode,
  group: () => {},
  kpi: drawKpi,
  barChart: drawBarChart,
  lineChart: drawLineChart,
  pieChart: drawPieChart,
  radarChart: drawRadarChart,
  gauge: drawGauge,
  table: drawTable,
  progress: drawProgress,
  ticker: drawTicker,
  clock: drawClock,
  deco: drawDeco,
  topology: drawTopology,
  funnel: drawFunnel,
  liquid: drawLiquid,
  flip: drawFlipNumber,
  scatter: drawScatter,
  wordCloud: drawWordCloud,
  statusLight: drawStatusLight,
  scene2d: drawScene2d,
}

export interface PaletteItem {
  kind: NodeKind
  label: string
  group: '基础图形' | '数据组件' | '辅助元素'
  w: number
  h: number
  /** 一句话卖点（原生 title 用） */
  hint: string
  /** 悬停说明：这个组件到底解决什么问题 */
  desc: string
  /** 悬停说明：典型用法 */
  use: string
  /** 是否靠数据集驱动 */
  needsData?: boolean
  /** 数据说明的自定义写法（例如「可选」的数据组件） */
  dataHint?: string
}

export const PALETTE: PaletteItem[] = [
  {
    kind: 'rect',
    label: '矩形',
    group: '基础图形',
    w: 240,
    h: 120,
    hint: '带圆角/渐变/描边的面板块',
    desc: '矩形色块，支持渐变填充、圆角、描边、阴影和外发光，是大屏里最常用的「面」。',
    use: '面板底板、卡片背景、色带分隔',
  },
  {
    kind: 'ellipse',
    label: '椭圆',
    group: '基础图形',
    w: 160,
    h: 160,
    hint: '圆形光晕、指示点',
    desc: '圆形或椭圆，可叠渐变与发光，宽度高度不等就变成椭圆。',
    use: '背景光晕、状态指示点、圆形头像框',
  },
  {
    kind: 'line',
    label: '直线',
    group: '基础图形',
    w: 240,
    h: 24,
    hint: '分隔线、连接线,支持箭头',
    desc: '一条直线（横、竖或任意角度），可加箭头和虚线，粗细由描边宽度控制。',
    use: '分隔线、流程连接线、强调下划线',
  },
  {
    kind: 'text',
    label: '文本',
    group: '基础图形',
    w: 280,
    h: 48,
    hint: '标题与说明文字',
    desc: '纯文字节点，支持字号、字重、行高、对齐、字间距，也可以填充渐变。',
    use: '标题、说明、单位注脚、数据标签',
  },
  {
    kind: 'image',
    label: '图片',
    group: '基础图形',
    w: 320,
    h: 200,
    hint: '上传或外链图片',
    desc: '位图节点，可以上传本地图片或填外链 URL，支持圆角、等比裁切与外发光。',
    use: 'logo、地图底图、产品/场景配图',
  },

  {
    kind: 'kpi',
    label: '指标卡',
    group: '数据组件',
    w: 220,
    h: 140,
    hint: '大数字 + 单位 + 同比趋势',
    desc: '大字号数值 + 单位 + 同比/环比小标签，用来放大单个关键数字。',
    use: '顶部核心指标区（今日通行、在线设备……）',
    needsData: true,
  },
  {
    kind: 'barChart',
    label: '柱状图',
    group: '数据组件',
    w: 520,
    h: 300,
    hint: '纵向/横向对比',
    desc: '柱状图，可横向/纵向、多系列、显示数值标签与网格，带入场动画。',
    use: '区域销售额、分类数量对比',
    needsData: true,
  },
  {
    kind: 'lineChart',
    label: '折线图',
    group: '数据组件',
    w: 520,
    h: 300,
    hint: '趋势曲线,支持面积与多系列',
    desc: '折线图，可切平滑曲线与面积填充，支持多系列、网格与图例。',
    use: '随时间变化的趋势（流量、通行量）',
    needsData: true,
  },
  {
    kind: 'pieChart',
    label: '环形图',
    group: '数据组件',
    w: 420,
    h: 300,
    hint: '占比,可设内半径',
    desc: '环形/饼图，内半径可调（调成 0 就是饼图），带引导线和图例。',
    use: '占比结构（业务分布、渠道构成）',
    needsData: true,
  },
  {
    kind: 'radarChart',
    label: '雷达图',
    group: '数据组件',
    w: 380,
    h: 320,
    hint: '多维度评分对比',
    desc: '雷达图，把多个维度的评分摊在同一张图上做形状对比，可多系列叠加。',
    use: '能力评估、多维度打分',
    needsData: true,
  },
  {
    kind: 'gauge',
    label: '仪表盘',
    group: '数据组件',
    w: 320,
    h: 240,
    hint: '刻度盘 + 指针,带分区色',
    desc: '半圆刻度盘 + 指针，可配分区色和中心读数，表达「在区间里的位置」。',
    use: '健康度、达成率、在线率',
    needsData: true,
  },
  {
    kind: 'table',
    label: '表格',
    group: '数据组件',
    w: 520,
    h: 280,
    hint: '明细列表,可格式化数值',
    desc: '表格，表头固定、支持斑马纹和多列，数值可按列格式化。',
    use: '明细排行、告警列表、工单清单',
    needsData: true,
  },
  {
    kind: 'progress',
    label: '进度条',
    group: '数据组件',
    w: 420,
    h: 240,
    hint: '占比进度列表',
    desc: '一组进度条，每行带标签、数值和彩色占比条，适合并列比较多个占比。',
    use: '设备在线率、任务完成度、资源占用',
    needsData: true,
  },
  {
    kind: 'ticker',
    label: '滚动列表',
    group: '数据组件',
    w: 520,
    h: 240,
    hint: '实时滚动的告警/事件流',
    desc: '自动向上滚动的列表，行高与速度可调，数据刷新后无缝续滚。',
    use: '实时告警、事件流、日志滚动',
    needsData: true,
  },

  {
    kind: 'clock',
    label: '时钟',
    group: '辅助元素',
    w: 220,
    h: 64,
    hint: '当前时间与日期',
    desc: '走时的时钟，可显示日期、星期，字号与强调色可调。',
    use: '右上角时间显示、夜间模式切换提示',
  },
  {
    kind: 'deco',
    label: '科技面板',
    group: '辅助元素',
    w: 520,
    h: 300,
    hint: '面板边框 + 标题,可换装饰样式',
    desc: '科技感容器：面板边框 + 四角 / 标题 / 扫描线等装饰，样式可切换，本身不承载数据。',
    use: '给图表做视觉容器、画面分区',
  },

  {
    kind: 'scene2d',
    label: '2D 场景',
    group: '数据组件',
    w: 640,
    h: 360,
    hint: '整块嵌入一个本地 2D 场景',
    desc: '把素材市场「2D 场景」里的整张场景作为一个元素嵌进来，内部元素按比例整体缩放，可随时换成别的场景。',
    use: '2D 拓扑 / 2.5D 设备布局大屏',
  },
  {
    kind: 'topology',
    label: '拓扑图',
    group: '数据组件',
    w: 640,
    h: 420,
    hint: '设备节点 + 连线,状态分色',
    desc: '网络 / 系统拓扑：设备节点按归一化坐标摆放，连线带流动光点和状态色，支持数据集刷新节点状态。',
    use: '网络架构、系统调用关系、链路健康度',
    needsData: true,
    dataHint: '可选：可先用示例结构，绑定数据集后状态自动刷新',
  },
  {
    kind: 'funnel',
    label: '漏斗图',
    group: '数据组件',
    w: 420,
    h: 300,
    hint: '逐级转化,带占比',
    desc: '漏斗图：每层宽度对应数值大小，逐级收窄，直观表达转化流失。',
    use: '转化漏斗、工单流转、请求链路',
    needsData: true,
  },
  {
    kind: 'scatter',
    label: '散点图',
    group: '数据组件',
    w: 520,
    h: 320,
    hint: '两个数值维度的分布',
    desc: '气泡散点图：横纵两个数值字段定位，第三字段控制气泡大小，可按分类着色。',
    use: '相关性分析、设备负载分布',
    needsData: true,
  },
  {
    kind: 'wordCloud',
    label: '词云',
    group: '数据组件',
    w: 460,
    h: 300,
    hint: '按权重放大关键词',
    desc: '词云：按数值权重决定字号，自动螺旋排布避免重叠，适合看热点与关键词分布。',
    use: '告警关键词、搜索热词、标签分布',
    needsData: true,
  },
  {
    kind: 'liquid',
    label: '水波球',
    group: '数据组件',
    w: 240,
    h: 240,
    hint: '水位 + 百分比,带波动画',
    desc: '水波球：一个百分比指标，用水位高低和双层波浪表达进度，中心显示数值。',
    use: '完成率、容量占用、达成度',
    needsData: true,
  },
  {
    kind: 'flip',
    label: '翻牌数字',
    group: '数据组件',
    w: 420,
    h: 120,
    hint: '逐位翻牌的大数字',
    desc: '翻牌数字：把数值拆成一位一张卡片，带千分位与前缀后缀，适合放大单个关键数字。',
    use: '交易额、累计量、实时计数',
    needsData: true,
  },
  {
    kind: 'statusLight',
    label: '状态灯',
    group: '数据组件',
    w: 340,
    h: 220,
    hint: '设备健康状态一览',
    desc: '状态灯列表：每行一个对象，用绿 / 黄 / 红呼吸灯表示正常、告警、故障。',
    use: '设备健康、服务状态、链路监控',
    needsData: true,
  },
]

/* ------------------------------------------------------------------ *
 * 组件说明（悬停解释）—— 组件库之外的 kind 也在这里登记
 * ------------------------------------------------------------------ */

const EXTRA_KIND_INFO: Record<string, Omit<KindInfo, 'kind' | 'fromPalette'>> = {
  group: {
    label: '分组',
    group: '容器',
    desc: '把多个元素打包成一个整体（分组），移动、缩放、旋转都一起走。',
    use: '把一张卡片的底板 + 标题 + 图表绑在一起',
  },
}

export interface KindInfo {
  kind: NodeKind | string
  label: string
  group?: string
  desc: string
  use?: string
  needsData?: boolean
  defaultSize?: { w: number; h: number }
  /** 是否来自左侧组件库 */
  fromPalette: boolean
}

/** 按 kind 取说明文案：组件库优先，其次分组等内置类型 */
export function kindInfo(kind: NodeKind | string): KindInfo {
  const item = PALETTE.find((p) => p.kind === kind)
  if (item) {
    return {
      kind: item.kind,
      label: item.label,
      group: item.group,
      desc: item.desc,
      use: item.use,
      needsData: item.needsData,
      defaultSize: { w: item.w, h: item.h },
      fromPalette: true,
    }
  }
  const extra = EXTRA_KIND_INFO[kind]
  if (extra) return { kind, ...extra, fromPalette: false }
  return { kind, label: String(kind), desc: '自定义元素。', fromPalette: false }
}

/* ------------------------------------------------------------------ *
 * 默认属性
 * ------------------------------------------------------------------ */

function defaultStyleFor(kind: NodeKind): Style {
  const s = emptyStyle()
  switch (kind) {
    case 'rect':
      s.fill = {
        type: 'linear',
        angle: 135,
        stops: [
          { offset: 0, color: 'rgba(30,70,130,0.55)' },
          { offset: 1, color: 'rgba(10,24,48,0.25)' },
        ],
      }
      s.stroke = { type: 'solid', color: 'rgba(51,225,237,0.45)' }
      s.strokeWidth = 1
      s.radius = 2
      break
    case 'ellipse':
      s.fill = {
        type: 'radial',
        stops: [
          { offset: 0, color: 'rgba(51,225,237,0.55)' },
          { offset: 1, color: 'rgba(51,225,237,0)' },
        ],
      }
      break
    case 'line':
      s.stroke = { type: 'solid', color: '#33E1ED' }
      s.strokeWidth = 2
      s.glow = { color: 'rgba(51,225,237,0.6)', blur: 8 }
      break
    case 'text':
      break
    case 'image':
      s.radius = 2
      break
    case 'kpi':
      s.fill = {
        type: 'linear',
        angle: 160,
        stops: [
          { offset: 0, color: 'rgba(24,52,96,0.72)' },
          { offset: 1, color: 'rgba(10,22,44,0.42)' },
        ],
      }
      s.stroke = { type: 'solid', color: 'rgba(61,139,255,0.30)' }
      s.radius = 2
      break
    case 'deco':
      s.fill = {
        type: 'linear',
        angle: 90,
        stops: [
          { offset: 0, color: 'rgba(18,42,82,0.62)' },
          { offset: 1, color: 'rgba(9,20,42,0.30)' },
        ],
      }
      s.stroke = { type: 'solid', color: 'rgba(61,139,255,0.45)' }
      s.radius = 2
      break
    default:
      break
  }
  return s
}

const DEFAULT_PROPS: Partial<Record<NodeKind, Record<string, any>>> = {
  rect: {},
  ellipse: {},
  line: { x1: 0, y1: 0.5, x2: 1, y2: 0.5, arrowEnd: false, arrowStart: false, arrowSize: 10 },
  text: { text: '双击编辑文本', fontSize: 22, fontWeight: 500, color: '#E8F6FF', align: 'left', valign: 'middle' },
  image: { src: '', fit: 'cover' },
  kpi: { label: '指标名称', value: 1280, unit: '', decimals: 0, trend: 5.2, trendLabel: '较昨日', sparkline: true },
  barChart: {
    categoryField: '',
    valueFields: [],
    colors: ['#33E1ED'],
    direction: 'vertical',
    showAxis: true,
    showGrid: true,
    showValues: true,
    barWidthRatio: 0.5,
    gradient: true,
  },
  lineChart: {
    xField: '',
    valueFields: [],
    seriesNames: [],
    colors: ['#33E1ED', '#9C6DFF'],
    smooth: true,
    area: true,
    showDots: false,
    showLegend: true,
    showGrid: true,
    showAxis: true,
  },
  pieChart: { categoryField: '', valueField: '', innerRadius: 0.6, showLegend: true, gapAngle: 2 },
  radarChart: { categoryField: '', valueFields: [], maxAxes: 8, showLegend: true },
  gauge: { value: 82, min: 0, max: 100, unit: '分', splitNumber: 5, aggregate: 'avg' },
  table: {
    columns: [],
    header: true,
    rowHeight: 32,
    zebra: true,
    highlightFirst: false,
    fontSize: 11,
  },
  progress: {
    labelField: '',
    valueField: '',
    maxField: '',
    barHeight: 8,
    gap: 34,
    colors: ['#33E1ED', '#3DDC97', '#9C6DFF'],
    showPercent: true,
    showCount: false,
  },
  ticker: { columns: [], rowHeight: 34, speed: 24, header: true, zebra: true },
  clock: { fontSize: 26, showDate: true, showWeek: true, align: 'left', accent: '#33E1ED' },
  deco: { variant: 'panel', title: '面板标题', subtitle: 'SUBTITLE', accent: '#33E1ED' },

  topology: {
    nodeSize: 16,
    lineWidth: 1.4,
    showLabels: true,
    showLegend: true,
    pulse: true,
    labelPos: 'bottom',
    dash: 'dashed',
    arrow: false,
    nodes: [
      { id: 'inet', name: '互联网', x: 0.5, y: 0.07, type: 'cloud', status: 'ok' },
      { id: 'fw', name: '边界防火墙', x: 0.5, y: 0.25, type: 'server', status: 'ok' },
      { id: 'core', name: '核心交换机', x: 0.5, y: 0.44, type: 'core', status: 'ok', value: '24 端口' },
      { id: 'sw1', name: '接入 1F', x: 0.2, y: 0.63, type: 'server', status: 'ok' },
      { id: 'sw2', name: '接入 2F', x: 0.5, y: 0.63, type: 'server', status: 'warn' },
      { id: 'sw3', name: '接入 3F', x: 0.8, y: 0.63, type: 'server', status: 'error' },
      { id: 'ap1', name: 'AP-12', x: 0.12, y: 0.85, type: 'ap', status: 'ok' },
      { id: 'ap2', name: 'AP-21', x: 0.32, y: 0.85, type: 'ap', status: 'warn' },
      { id: 'srv', name: '业务服务器', x: 0.62, y: 0.85, type: 'server', status: 'ok' },
      { id: 'db', name: '数据库', x: 0.86, y: 0.85, type: 'db', status: 'ok' },
    ],
    links: [
      { from: 'inet', to: 'fw', status: 'ok' },
      { from: 'fw', to: 'core', status: 'ok' },
      { from: 'core', to: 'sw1', status: 'ok' },
      { from: 'core', to: 'sw2', status: 'warn' },
      { from: 'core', to: 'sw3', status: 'error' },
      { from: 'sw1', to: 'ap1', status: 'ok' },
      { from: 'sw2', to: 'ap2', status: 'warn' },
      { from: 'sw3', to: 'srv', status: 'ok' },
      { from: 'core', to: 'srv', status: 'ok' },
      { from: 'core', to: 'db', status: 'ok' },
    ],
  },
  funnel: {
    nameField: 'name',
    valueField: 'value',
    colors: ['#33E1ED', '#3D8BFF', '#9C6DFF', '#FFB454', '#3DDC97'],
    gap: 4,
    padding: 26,
    sort: true,
    showPercent: true,
    decimals: 0,
    staticRows: [
      { name: '曝光', value: 12800 },
      { name: '进线', value: 8600 },
      { name: '受理', value: 5400 },
      { name: '处理中', value: 3200 },
      { name: '已解决', value: 1860 },
    ],
  },
  scatter: {
    xField: 'x',
    yField: 'y',
    sizeField: 'size',
    categoryField: 'cat',
    colors: ['#33E1ED', '#9C6DFF', '#FFB454', '#3DDC97'],
    dotSize: 6,
    opacity: 0.72,
    showAxis: true,
    showGrid: true,
    showLegend: true,
    staticRows: [
      { x: 12, y: 42, size: 8, cat: '华东' },
      { x: 18, y: 55, size: 14, cat: '华东' },
      { x: 24, y: 38, size: 6, cat: '华北' },
      { x: 31, y: 62, size: 18, cat: '华北' },
      { x: 38, y: 48, size: 10, cat: '华南' },
      { x: 44, y: 71, size: 22, cat: '华东' },
      { x: 52, y: 57, size: 12, cat: '华南' },
      { x: 58, y: 82, size: 26, cat: '华北' },
      { x: 63, y: 64, size: 15, cat: '华南' },
      { x: 69, y: 45, size: 9, cat: '华东' },
      { x: 74, y: 76, size: 19, cat: '华北' },
      { x: 82, y: 58, size: 11, cat: '华南' },
      { x: 88, y: 88, size: 24, cat: '华东' },
      { x: 93, y: 69, size: 13, cat: '华北' },
    ],
  },
  wordCloud: {
    nameField: 'name',
    valueField: 'value',
    colors: ['#33E1ED', '#3D8BFF', '#9C6DFF', '#FFB454', '#3DDC97', '#FF6B6B'],
    minSize: 12,
    maxSize: 40,
    maxWords: 24,
    words: [
      { name: '等待超时', value: 120 },
      { name: '网络抖动', value: 96 },
      { name: '磁盘告警', value: 88 },
      { name: '证书过期', value: 74 },
      { name: '连接池满', value: 68 },
      { name: '慢查询', value: 62 },
      { name: '内存泄漏', value: 55 },
      { name: 'CPU 飙高', value: 52 },
      { name: '限流', value: 44 },
      { name: '重试', value: 40 },
      { name: '心跳丢失', value: 36 },
      { name: '队列积压', value: 32 },
      { name: '登录失败', value: 28 },
      { name: '接口 5xx', value: 25 },
      { name: 'DNS 解析', value: 20 },
      { name: '网关超时', value: 18 },
    ],
  },
  liquid: { value: 68, min: 0, max: 100, label: '容量占用', decimals: 0, waves: 2, color: '#33E1ED', showPercent: true, valueField: '' },
  flip: { value: 1286420, prefix: '¥', suffix: '', decimals: 0, label: '本月交易额', color: '#33E1ED', valueField: '' },
  scene2d: {
    sceneId: '',
    sceneName: '',
    fit: 'contain',
    scene: null,
  },

  statusLight: {
    columns: 1,
    dotSize: 5,
    rowHeight: 30,
    blink: true,
    nameField: 'name',
    statusField: 'status',
    items: [
      { name: '核心交换机', status: 'ok' },
      { name: '边界防火墙', status: 'ok', value: '98%' },
      { name: '接入 2F', status: 'warn', value: '72%' },
      { name: '出口链路', status: 'error', value: 'DOWN' },
      { name: '业务服务器', status: 'ok', value: '45%' },
      { name: '数据库主库', status: 'ok', value: '31%' },
    ],
  },
}

export function defaultProps(kind: NodeKind): Record<string, any> {
  return JSON.parse(JSON.stringify(DEFAULT_PROPS[kind] ?? {}))
}

export function createNode(kind: NodeKind, box: { x: number; y: number; w: number; h: number }, name?: string): SceneNode {
  const item = PALETTE.find((p) => p.kind === kind)
  return {
    id: `n_${Math.random().toString(36).slice(2, 10)}`,
    kind,
    name: name || item?.label || kind,
    x: Math.round(box.x),
    y: Math.round(box.y),
    w: Math.round(box.w),
    h: Math.round(box.h),
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    style: defaultStyleFor(kind),
    props: defaultProps(kind),
    data: { mode: 'static', refreshMs: 0 },
    animation: { enter: kind === 'deco' ? 'fade' : 'fade', loop: 'none', duration: 800, delay: 0 },
    ...(kind === 'group' ? { children: [] } : {}),
  }
}
