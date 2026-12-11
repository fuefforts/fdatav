import { useEditor } from '../store/editor'
import { goList, goView } from '../router'
import { Icon } from './Icons'
import { IconButton } from './ui'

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
