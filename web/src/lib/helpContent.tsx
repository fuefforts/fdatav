import type { Dataset, Layer, SceneNode } from '../types'
import { kindInfo } from '../engine/registry'
import type { HelpContent, HelpRow } from '../store/help'
import { Icon, KindIcon } from '../components/Icons'

/**
 * 悬浮解释的文案工厂 —— 组件库 / 图层 / 元素 / 画布共用同一套说明，
 * 保证「同一个东西在哪里悬停，看到的解释都一致」。
 */

/* ------------------------------------------------------------------ *
 * 图层
 * ------------------------------------------------------------------ */

/** 按图层名推断它的角色，用户自己新建的图层也能得到一句像样的解释 */
const LAYER_ROLES: { match: string[]; desc: string }[] = [
  {
    match: ['背景', '底图', 'bg'],
    desc: '打底层：底色、光晕、点阵网格这类纯装饰，通常锁定起来，避免点选画布时误选到它。',
  },
  {
    match: ['面板', '容器', '边框'],
    desc: '容器层：科技面板边框和面板标题，本身不承载数据，作用是给图表划出视觉分区。',
  },
  {
    match: ['数据', '图表', '指标', 'content'],
    desc: '数据层：真正承载业务的图表、指标卡、表格，绑定数据集后会按设置的间隔自动刷新。',
  },
  {
    match: ['装饰', '氛围', '标题', '特效'],
    desc: '装饰层：主标题、时钟、扫描线、四角定位这类氛围元素，不承载数据，可以整层隐藏做减法。',
  },
  {
    match: ['交互', '按钮', '热区'],
    desc: '交互层：按钮、热区等可点击的元素，一般放在最上层，避免被别的元素压住。',
  },
]

function layerRoleDesc(layer: Layer): string {
  if (layer.description) return layer.description
  const lower = layer.name.toLowerCase()
  const hit = LAYER_ROLES.find((r) => r.match.some((m) => lower.includes(m.toLowerCase())))
  return hit?.desc ?? '这一层的元素会被当成一个整体来绘制：显隐、锁定、不透明度、混合模式都作用在整层上。'
}

function summarizeKinds(nodes: SceneNode[]): string {
  const counts = new Map<string, number>()
  for (const n of nodes) {
    if (n.kind === 'group') {
      counts.set('分组', (counts.get('分组') ?? 0) + 1)
      continue
    }
    const label = kindInfo(n.kind).label
    counts.set(label, (counts.get(label) ?? 0) + 1)
  }
  if (!counts.size) return '空图层'
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([label, n]) => (n > 1 ? `${label} ×${n}` : label))
    .join('、')
}

function layerStateText(layer: Layer): string {
  const bits: string[] = [layer.visible ? '显示中' : '已隐藏']
  bits.push(layer.locked ? '已锁定' : '未锁定')
  if (layer.opacity < 1) bits.push(`不透明度 ${Math.round(layer.opacity * 100)}%`)
  if (layer.blend && layer.blend !== 'source-over') bits.push(`混合模式 ${layer.blend}`)
  return bits.join(' · ')
}

export function layerHelp(layer: Layer, index: number, total: number): HelpContent {
  const pos: string[] = []
  if (index === 0) pos.push('最底层')
  if (index === total - 1 && total > 1) pos.push('最上层')
  const rows: HelpRow[] = [
    { k: '层序', v: `自下而上第 ${index + 1} / ${total} 层${pos.length ? ` · ${pos.join(' · ')}` : ''}` },
    { k: '元素', v: `${layer.nodes.length} 个 · ${summarizeKinds(layer.nodes)}` },
    { k: '状态', v: layerStateText(layer) },
  ]

  const names = layer.nodes
    .slice(-4)
    .reverse()
    .map((n) => n.name)
    .join(' / ')

  return {
    kicker: `图层 ${index + 1} / ${total}`,
    title: layer.name,
    icon: <Icon name="layers" size={16} />,
    desc: layerRoleDesc(layer),
    rows,
    note: names
      ? `层内元素（上层在上）：${names}${layer.nodes.length > 4 ? ' …' : ''}`
      : '空图层：把元素拖进来，或用左侧组件库添加后移动到这一层。',
  }
}

/* ------------------------------------------------------------------ *
 * 元素
 * ------------------------------------------------------------------ */

function fmtInterval(ms: number): string {
  if (!ms) return '不自动刷新'
  if (ms >= 60_000) return `每 ${Math.round(ms / 60_000)} 分钟刷新`
  return `每 ${Math.round(ms / 1_000)} 秒刷新`
}

export function nodeHelp(
  node: SceneNode,
  ctx: { layerName?: string; datasets?: Dataset[]; parentName?: string } = {}
): HelpContent {
  const info = kindInfo(node.kind)
  const rows: HelpRow[] = [
    {
      k: '类型',
      v:
        node.kind === 'group'
          ? `分组 · ${node.children?.length ?? 0} 个子元素`
          : info.label,
    },
    {
      k: '尺寸',
      v: `${Math.round(node.w)} × ${Math.round(node.h)}${node.rotation ? ` · 旋转 ${Math.round(node.rotation)}°` : ''}`,
    },
  ]

  if (info.needsData) {
    const binding = node.data
    if (binding?.mode === 'dataset' && binding.datasetId) {
      const ds = ctx.datasets?.find((d) => d.id === binding.datasetId)
      rows.push({
        k: '数据',
        v: `${ds?.name ?? '数据集'} · ${fmtInterval(binding.refreshMs)}`,
      })
    } else {
      rows.push({ k: '数据', v: '未绑定数据集，当前用静态示例数据' })
    }
  }

  const state: string[] = [node.visible ? '显示中' : '已隐藏']
  if (node.locked) state.push('已锁定')
  if (node.opacity < 1) state.push(`不透明度 ${Math.round(node.opacity * 100)}%`)
  rows.push({ k: '状态', v: state.join(' · ') })

  const scope = [ctx.layerName, ctx.parentName ? `${ctx.parentName} 内` : null, info.group ?? '元素']
    .filter(Boolean)
    .join(' · ')

  const note =
    node.kind === 'group'
      ? '拖动 / 缩放 / 旋转会带上组内所有元素；双击组内元素或 Alt + 点击可进入组，左侧「图层」面板能展开看组内清单。'
      : info.use
        ? `常见用法：${info.use}`
        : undefined

  return {
    kicker: scope,
    title: node.name,
    icon: <KindIcon kind={node.kind} size={16} />,
    desc: info.desc,
    rows,
    note,
  }
}
