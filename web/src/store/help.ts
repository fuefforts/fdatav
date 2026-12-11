import { create } from 'zustand'
import type { ReactNode } from 'react'

/**
 * 悬浮解释（Hover Help）—— 编辑器的「随手说明书」。
 *
 * 组件库、图层、元素、画布上的对象在鼠标悬停时弹出同一张说明卡，
 * 解释「这是什么、用来干什么、当前状态如何」。
 * 状态放在 store 里，卡片由 <HoverHelp /> 统一定点渲染，避免每个列表项各写一套 tooltip。
 */

export interface HelpRow {
  k: string
  v: string
}

export interface HelpContent {
  /** 标题上方的小字：分组 / 类型 / 层级 */
  kicker?: string
  title: string
  /** 一句话说明它是干什么的 */
  desc?: string
  /** 结构化信息：尺寸、状态、数据绑定等 */
  rows?: HelpRow[]
  /** 底部提示：使用建议或注意事项 */
  note?: string
  /** 标题左侧图标 */
  icon?: ReactNode
  /** 强调色，默认取 --cyan */
  accent?: string
}

export interface HelpRect {
  left: number
  top: number
  width: number
  height: number
}

export interface HelpTip {
  seq: number
  content: HelpContent
  rect: HelpRect
  placement: 'right' | 'left' | 'top' | 'bottom'
  /** 是否跟随指针（画布悬停时用指针位置，卡片更贴合手感） */
  pinned: boolean
  /** 谁弹出来的：canvas / palette / layer …，用于只关闭自己那一份 */
  origin?: string
}

interface ShowOptions {
  /** 以元素为准定位 */
  el?: HTMLElement | null
  /** 或以屏幕矩形为准定位（画布元素用） */
  rect?: HelpRect | DOMRect
  content: HelpContent
  /** 延迟毫秒数，避免扫过时乱闪；已有卡片在显示时立即切换 */
  delay?: number
  placement?: HelpTip['placement']
  pinned?: boolean
  origin?: string
}

interface HelpState {
  tip: HelpTip | null
  show: (opts: ShowOptions) => void
  hide: () => void
}

let timer: ReturnType<typeof setTimeout> | null = null
let seq = 0

function clearTimer() {
  if (timer !== null) {
    clearTimeout(timer)
    timer = null
  }
}

function toRect(input: HelpRect | DOMRect): HelpRect {
  return { left: input.left, top: input.top, width: input.width, height: input.height }
}

export const useHelp = create<HelpState>((set, get) => ({
  tip: null,

  show: ({ el, rect, content, delay = 260, placement = 'right', pinned = false, origin }) => {
    let box: HelpRect | null = rect ? toRect(rect) : null
    if (!box && el) {
      const r = el.getBoundingClientRect()
      box = { left: r.left, top: r.top, width: r.width, height: r.height }
    }
    if (!box) return

    // 从另一个对象直接滑过来时不做延迟，卡片就像是跟着手走
    const immediate = delay === 0 || get().tip !== null
    const commit = () =>
      set({ tip: { seq: ++seq, content, rect: box!, placement, pinned, origin } })

    clearTimer()
    if (immediate) {
      commit()
      return
    }
    timer = setTimeout(() => {
      timer = null
      commit()
    }, delay)
  },

  hide: () => {
    clearTimer()
    if (get().tip !== null) set({ tip: null })
  },
}))

/** 事件处理器便捷写法：悬停进入时展示 */
export function helpOn(
  content: HelpContent | (() => HelpContent),
  opts?: Omit<ShowOptions, 'content' | 'el'>
) {
  return (e: { currentTarget: HTMLElement }) => {
    useHelp.getState().show({
      el: e.currentTarget,
      content: typeof content === 'function' ? content() : content,
      ...opts,
    })
  }
}

export const hideHelp = () => useHelp.getState().hide()
