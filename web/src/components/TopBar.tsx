import { useEditor } from '../store/editor'
import { goList, goView } from '../router'
import { Icon } from './Icons'
import { useHelp } from '../store/help'

export function TopBar({
  onSave,
  onOpenDatasets,
}: {
  onSave: () => void
  onOpenDatasets: () => void
}) {
  const doc = useEditor((s) => s.doc)
  const screenId = useEditor((s) => s.screenId)
  const saveStatus = useEditor((s) => s.saveStatus)
  const dirty = useEditor((s) => s.dirty)
  const past = useEditor((s) => s.past.length)
  const future = useEditor((s) => s.future.length)
  const undo = useEditor((s) => s.undo)
  const redo = useEditor((s) => s.redo)
  const patchNode = useEditor((s) => s.patchNode)
  const setDoc = useEditor((s) => s.setDoc)
  const showRulers = useEditor((s) => s.showRulers)
  const setShowRulers = useEditor((s) => s.setShowRulers)
  const snapEnabled = useEditor((s) => s.snapEnabled)
  const gridSnap = useEditor((s) => s.gridSnap)
  const setSnap = useEditor((s) => s.setSnap)
  const toggleGrid = useEditor((s) => s.toggleGrid)
  const selectedIds = useEditor((s) => s.selectedIds)
  const group = useEditor((s) => s.group)
  const ungroup = useEditor((s) => s.ungroup)
  const showHelp = useHelp((s) => s.show)
  const hideHelp = useHelp((s) => s.hide)

  const canGroup = selectedIds.length >= 2
  const canUngroup = useEditor((s) =>
    s.doc.layers.some((l) =>
      l.nodes.some((n) => selectedIds.includes(n.id) && n.kind === 'group' && (n.children?.length ?? 0) > 0)
    )
  )

  const state = saveStatus === 'saving' ? 'saving' : saveStatus === 'error' ? 'error' : dirty ? 'dirty' : 'saved'
  const stateText =
    state === 'saving' ? '保存中…' : state === 'error' ? '保存失败' : state === 'dirty' ? '未保存' : '已保存'

  return (
    <div className="topbar">
      <div className="brand" style={{ borderRight: 'none', paddingRight: 4 }}>
        <div className="logo" />
      </div>
      <button className="btn ghost icon" title="返回大屏列表" onClick={goList}>
        <Icon name="arrowLeft" size={16} />
      </button>

      <input
        className="screen-name"
        value={doc.name}
        onChange={(e) => setDoc({ name: e.target.value })}
        title="大屏名称"
      />

      <div className="save-state">
        <span className={`dot ${state}`} />
        {stateText}
      </div>

      <div style={{ width: 1, height: 22, background: 'var(--line)' }} />

      <button className="btn ghost icon" onClick={undo} disabled={!past} title="撤销 ⌘Z">
        <Icon name="undo" size={16} />
      </button>
      <button className="btn ghost icon" onClick={redo} disabled={!future} title="重做 ⌘⇧Z">
        <Icon name="redo" size={16} />
      </button>

      <div style={{ width: 1, height: 22, background: 'var(--line)' }} />

      <button
        className={`btn ghost ${canGroup ? 'ready' : ''}`}
        onClick={group}
        disabled={!canGroup}
        title="组合选中元素（⌘G）"
        onMouseEnter={(e) =>
          showHelp({
            el: e.currentTarget,
            delay: 420,
            origin: 'toolbar',
            content: {
              kicker: '编辑',
              title: '组合 ⌘G',
              icon: <Icon name="group" size={16} />,
              desc: '把选中的多个元素打成一个组：之后拖动、缩放、旋转、显隐、删除都作为整体一起生效。',
              rows: [
                { k: '用法', v: '选中 2 个及以上元素 → 点这个按钮（或 ⌘G）' },
                { k: '进入组', v: '画布上双击组内元素，或 Alt + 点击' },
              ],
              note: '组内元素仍是独立组件：在左侧「图层」面板展开组，就能单独选中、改名、显隐。⇧⌘G 解组。',
            },
          })
        }
        onMouseLeave={hideHelp}
      >
        <Icon name="group" size={15} /> 组合
      </button>
      <button
        className={`btn ghost ${canUngroup ? 'ready' : ''}`}
        onClick={ungroup}
        disabled={!canUngroup}
        title="解散选中的组（⇧⌘G）"
        onMouseEnter={(e) =>
          showHelp({
            el: e.currentTarget,
            delay: 420,
            origin: 'toolbar',
            content: {
              kicker: '编辑',
              title: '解组 ⇧⌘G',
              icon: <Icon name="ungroup" size={16} />,
              desc: '把选中的组打散回原来的元素，位置会按组内的相对坐标还原成世界坐标，画面看起来不变。',
              rows: [
                { k: '用法', v: '选中一个组 → 点这个按钮（或 ⇧⌘G）' },
                { k: '提示', v: '组内元素会铺回所在图层，按原来的顺序叠放' },
              ],
            },
          })
        }
        onMouseLeave={hideHelp}
      >
        <Icon name="ungroup" size={15} /> 解组
      </button>

      <div style={{ width: 1, height: 22, background: 'var(--line)' }} />

      <button
        className={`btn ghost icon ${doc.showGrid ? 'on' : ''}`}
        onClick={toggleGrid}
        title="显示网格"
        style={{ color: doc.showGrid ? 'var(--accent)' : undefined }}
      >
        <Icon name="grid" size={16} />
      </button>
      <button
        className="btn ghost icon"
        onClick={() => setSnap(!snapEnabled, gridSnap)}
        title="对齐吸附"
        style={{ color: snapEnabled ? 'var(--accent)' : undefined }}
      >
        <Icon name="magnet" size={16} />
      </button>
      <button
        className="btn ghost icon"
        onClick={() => setShowRulers(!showRulers)}
        title="标尺"
        style={{ color: showRulers ? 'var(--accent)' : undefined }}
      >
        <Icon name="fit" size={16} />
      </button>

      <div className="spacer" />

      <button className="btn" onClick={onOpenDatasets} title="管理本地 SQLite 数据源">
        <Icon name="database" size={14} /> 数据源
      </button>
      <button className="btn" onClick={() => screenId && goView(screenId)} title="全屏预览">
        <Icon name="play" size={14} /> 预览
      </button>
      <button className={`btn primary`} onClick={onSave} disabled={state === 'saving'}>
        <Icon name="save" size={14} /> 保存
      </button>
    </div>
  )
}
