import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { useHelp } from '../store/help'

/**
 * 悬浮说明卡：全编辑器只渲染这一张，位置跟着当前悬停的对象走。
 * 定位策略：优先放在对象右侧，放不下依次翻到左侧 / 上方 / 下方，最后贴边收进视口。
 */

const GAP = 12
const PAD = 10
const CARD_WIDTH = 268

export function HoverHelp() {
  const tip = useHelp((s) => s.tip)
  const hide = useHelp((s) => s.hide)
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<CSSProperties>({
    left: -9999,
    top: -9999,
    width: CARD_WIDTH,
    visibility: 'hidden',
  })

  useLayoutEffect(() => {
    if (!tip || !ref.current) return
    const el = ref.current
    const w = el.offsetWidth
    const h = el.offsetHeight
    const vw = window.innerWidth
    const vh = window.innerHeight
    const r = tip.rect

    let side = tip.placement
    if (side === 'right' && r.left + r.width + GAP + w > vw - PAD) side = 'left'
    else if (side === 'left' && r.left - GAP - w < PAD) side = 'right'

    if (side === 'top' || side === 'bottom') {
      const above = r.top - GAP - h
      const below = vh - (r.top + r.height) - GAP - h
      if (side === 'top' && above < PAD) side = below >= PAD ? 'bottom' : 'right'
      else if (side === 'bottom' && below < PAD) side = above >= PAD ? 'top' : 'right'
    }

    let left = side === 'right' ? r.left + r.width + GAP : r.left - w - GAP
    let top = r.top
    if (side === 'top') top = r.top - h - GAP
    if (side === 'bottom') top = r.top + r.height + GAP

    left = Math.max(PAD, Math.min(left, vw - w - PAD))
    top = Math.max(PAD, Math.min(top, vh - h - PAD))

    setPos({ left, top, width: CARD_WIDTH, visibility: 'visible' })
  }, [tip])

  // 面板滚动 / 窗口缩放后原来的坐标就失效了，直接收起
  useEffect(() => {
    if (!tip) return
    const onAny = () => hide()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hide()
    }
    window.addEventListener('scroll', onAny, true)
    window.addEventListener('resize', onAny)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('scroll', onAny, true)
      window.removeEventListener('resize', onAny)
      window.removeEventListener('keydown', onKey)
    }
  }, [tip, hide])

  if (!tip) return null
  const { content } = tip

  return (
    <div
      ref={ref}
      className={`help-card ${tip.pinned ? 'pinned' : ''}`}
      style={{ ...pos, ...(content.accent ? ({ '--help-accent': content.accent } as CSSProperties) : {}) }}
      role="tooltip"
    >
      <div className="help-head">
        {content.icon && <span className="help-icon">{content.icon}</span>}
        <div className="help-head-text">
          {content.kicker && <div className="help-kicker">{content.kicker}</div>}
          <div className="help-title">{content.title}</div>
        </div>
      </div>
      {content.desc && <div className="help-desc">{content.desc}</div>}
      {content.rows && content.rows.length > 0 && (
        <div className="help-rows">
          {content.rows.map((row, i) => (
            <div className="help-row" key={`${row.k}-${i}`}>
              <span className="help-row-k">{row.k}</span>
              <span className="help-row-v">{row.v}</span>
            </div>
          ))}
        </div>
      )}
      {content.note && <div className="help-note">{content.note}</div>}
    </div>
  )
}
