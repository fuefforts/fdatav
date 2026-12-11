import type { DataFrame, ScreenDoc, SceneNode } from '../types'

export type { DataFrame }

/** 图片缓存:加载完成后由下一次 rAF 帧自然绘制出来 */
export class ImageStore {
  private map = new Map<string, { img: HTMLImageElement; loaded: boolean; failed: boolean }>()

  get(src: string | undefined): HTMLImageElement | null {
    if (!src) return null
    let entry = this.map.get(src)
    if (!entry) {
      const img = new Image()
      const rec = { img, loaded: false, failed: false }
      img.crossOrigin = 'anonymous'
      img.onload = () => {
        rec.loaded = true
      }
      img.onerror = () => {
        rec.failed = true
      }
      img.src = src
      this.map.set(src, rec)
      entry = rec
    }
    return entry.loaded ? entry.img : null
  }

  has(src: string): boolean {
    return !!this.map.get(src)?.loaded
  }

  clear() {
    this.map.clear()
  }
}

export interface RenderEnv {
  /** 绝对时间戳(ms) */
  now: number
  /** 自页面启动以来的毫秒数,循环动画用 */
  t: number
  /** 数据集 id → DataFrame */
  data: Record<string, DataFrame>
  theme: ScreenDoc['theme']
  /** 是否处于编辑器(编辑器里可以少画一些动画) */
  editor: boolean
  /** 当前视口缩放 */
  scale: number
  image: ImageStore
  /** 节点首次出现至今的毫秒数,用于入场动画 */
  ageOf(nodeId: string): number
  /** 鼠标悬停 / 选中的节点 id */
  hoverId: string | null
  selectedIds: Set<string>
}

/** 把 props.staticRows 统一成 DataFrame */
export function staticFrame(rows: any[] | undefined): DataFrame | null {
  if (!Array.isArray(rows) || rows.length === 0) return null
  const columns: DataFrame['columns'] = []
  const seen = new Set<string>()
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue
    for (const key of Object.keys(row)) {
      if (seen.has(key)) continue
      seen.add(key)
      const sample = rows.find((r) => r?.[key] != null)?.[key]
      columns.push({ key, label: key, type: typeof sample === 'number' ? 'number' : 'string' })
    }
  }
  return { columns, rows, source: 'static' }
}

/** 解析一个节点应当使用的数据 */
export function resolveFrame(node: SceneNode, env: RenderEnv): DataFrame | null {
  if (node.data?.mode === 'dataset' && node.data.datasetId) {
    return env.data[node.data.datasetId] || null
  }
  const rows = node.props?.staticRows
  if (Array.isArray(rows) && rows.length) return staticFrame(rows)
  return null
}

/** 数字列取值 */
export function numOf(row: Record<string, any> | undefined, key?: string): number {
  if (!row || !key) return NaN
  const v = row[key]
  return typeof v === 'number' ? v : Number(v)
}
