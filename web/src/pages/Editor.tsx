import { useEffect, useMemo, useRef, useState } from 'react'
import { useEditor } from '../store/editor'
import { useDataStore } from '../store/data'
import { api } from '../api'
import { CanvasStage } from '../components/CanvasStage'
import { HoverHelp } from '../components/HoverHelp'
import { TopBar } from '../components/TopBar'
import { Palette } from '../components/Palette'
import { LayerPanel } from '../components/LayerPanel'
import { Inspector } from '../components/Inspector'
import { DatasetsDialog } from '../components/DatasetsDialog'
import { Icon } from '../components/Icons'
import { goList } from '../router'
import { makeThumbnail } from '../lib/thumbnail'
import { collectSelected } from '../engine/render'
import { applyParentChain } from '../engine/geometry'
import { useSceneData } from '../hooks/useSceneData'
import { useHelp } from '../store/help'

export function EditorPage({ id }: { id: string }) {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [leftTab, setLeftTab] = useState<'palette' | 'layers'>('palette')
  const [showDs, setShowDs] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const savingRef = useRef(false)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const showHelp = useHelp((s) => s.show)
  const hideHelp = useHelp((s) => s.hide)

  const doc = useEditor((s) => s.doc)
  const loaded = useEditor((s) => s.loaded)
  const loadDoc = useEditor((s) => s.loadDoc)
  const setDatasets = useEditor((s) => s.setDatasets)
  const selectedIds = useEditor((s) => s.selectedIds)
  const zoom = useEditor((s) => s.zoom)
  const dirty = useEditor((s) => s.dirty)
  const saveStatus = useEditor((s) => s.saveStatus)
  const saveError = useEditor((s) => s.saveError)
  const saveStatusLabel = saveStatus

  useSceneData(loaded ? doc : null)

  const notify = (msg: string) => {
    setToast(msg)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 2400)
  }

  /* ---------- 载入 ---------- */
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setLoading(true)
      try {
        const [screen, ds] = await Promise.all([api.getScreen(id), api.listDatasets()])
        if (cancelled) return
        loadDoc(screen.id, screen.doc, screen.version)
        setDatasets(ds.items)
        setError('')
      } catch (err: any) {
        if (!cancelled) setError(err.message || '加载失败')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [id, loadDoc, setDatasets])

  /* ---------- 保存 ---------- */
  const save = async (manual = false) => {
    const s = useEditor.getState()
    if (!s.screenId || savingRef.current) return
    if (!s.dirty && !manual) return
    savingRef.current = true
    s.markSaved('saving')
    try {
      const thumb = makeThumbnail(s.doc, useDataStore.getState().frames, 480)
      const res = await api.saveScreen(s.screenId, s.doc, s.version, thumb ?? undefined)
      s.markSaved('saved', null, res.version)
      if (manual) notify('已保存到本地 SQLite')
    } catch (err: any) {
      s.markSaved('error', err.message || '保存失败')
      notify(err.message || '保存失败')
    } finally {
      savingRef.current = false
    }
  }

  // 自动保存(防抖)
  useEffect(() => {
    if (!loaded || !dirty) return
    const t = setTimeout(() => save(false), 1200)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, dirty, loaded])

  // 离开页面前提醒
  useEffect(() => {
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (useEditor.getState().dirty) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', beforeUnload)
    return () => window.removeEventListener('beforeunload', beforeUnload)
  }, [])

  /* ---------- 快捷键 ---------- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }
      const s = useEditor.getState()
      const mod = e.metaKey || e.ctrlKey

      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault()
        save(true)
        return
      }
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) s.redo()
        else s.undo()
        return
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        s.redo()
        return
      }
      if (mod && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        s.selectAll()
        return
      }
      if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault()
        s.duplicateSelected()
        return
      }
      if (mod && e.key.toLowerCase() === 'c') {
        s.copySelected()
        return
      }
      if (mod && e.key.toLowerCase() === 'v') {
        s.paste()
        return
      }
      if (mod && e.key.toLowerCase() === 'g') {
        e.preventDefault()
        if (e.shiftKey) s.ungroup()
        else s.group()
        return
      }
      if (mod && e.key === '0') {
        e.preventDefault()
        window.dispatchEvent(new Event('datav:fit'))
        return
      }
      if (mod && (e.key === '=' || e.key === '+')) {
        e.preventDefault()
        s.setZoom(s.zoom * 1.2)
        return
      }
      if (mod && e.key === '-') {
        e.preventDefault()
        s.setZoom(s.zoom / 1.2)
        return
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (s.selectedIds.length) {
          e.preventDefault()
          s.deleteSelected()
        }
        return
      }
      if (e.key === 'Escape') {
        s.clearSelection()
        return
      }
      if (e.key.startsWith('Arrow') && s.selectedIds.length) {
        e.preventDefault()
        const step = e.shiftKey ? 10 : 1
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
        s.updateNodes(s.selectedIds, (n) => {
          n.x += dx
          n.y += dy
        })
        return
      }
      if (e.key === '[') {
        s.reorder('backward')
        return
      }
      if (e.key === ']') {
        s.reorder('forward')
        return
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const selectedInfo = useMemo(() => {
    if (!selectedIds.length) return null
    const entries = collectSelected(doc, selectedIds)
    if (!entries.length) return null
    if (entries.length > 1) return { name: '', count: selectedIds.length, w: 0, h: 0, x: 0, y: 0 }
    const { node, parents } = entries[0]
    // 组内元素显示它在画板上的世界坐标
    const tl = applyParentChain({ x: node.x, y: node.y }, parents)
    return { name: node.name, count: 1, w: node.w, h: node.h, x: tl.x, y: tl.y }
  }, [doc, selectedIds])

  if (loading) {
    return (
      <div className="loading-page">
        <div className="spinner" />
        正在从 SQLite 载入大屏…
      </div>
    )
  }

  if (error) {
    return (
      <div className="loading-page">
        <Icon name="close" size={26} />
        <div>{error}</div>
        <button className="btn" onClick={goList}>
          返回列表
        </button>
      </div>
    )
  }

  return (
    <div className="editor">
      <HoverHelp />
      <TopBar onSave={() => save(true)} onOpenDatasets={() => setShowDs(true)} />

      <div className="main">
        <div className="sidebar">
          <div className="tabs">
            <button
              className={`tab ${leftTab === 'palette' ? 'active' : ''}`}
              onClick={() => setLeftTab('palette')}
              onMouseEnter={(e) => {
                const el = e.currentTarget
                showHelp({
                  el,
                  delay: 420,
                  content: {
                    kicker: '左侧面板',
                    title: '组件库',
                    icon: <Icon name="shapes" size={16} />,
                    desc: '16 种可加入画布的组件，分三组：基础图形负责「面」，数据组件负责业务数字，辅助元素负责氛围。',
                    rows: [{ k: '用法', v: '点一下 → 按默认尺寸加到当前图层中心' }],
                    note: '鼠标停在任何组件上，都能看到它具体是干什么的。',
                  },
                })
              }}
              onMouseLeave={hideHelp}
            >
              <Icon name="shapes" size={13} /> 组件
            </button>
            <button
              className={`tab ${leftTab === 'layers' ? 'active' : ''}`}
              onClick={() => setLeftTab('layers')}
              onMouseEnter={(e) => {
                const el = e.currentTarget
                showHelp({
                  el,
                  delay: 420,
                  content: {
                    kicker: '左侧面板',
                    title: '图层面板',
                    icon: <Icon name="layers" size={16} />,
                    desc: '图层是绘制单元：列表越靠下的图层越先画（压在最底下），同一图层里靠后的元素也画在上面。',
                    rows: [
                      { k: '当前', v: `${doc.layers.length} 个图层` },
                      { k: '操作', v: '单击切换图层 · 双击改名 · 眼睛隐藏 · 锁头锁定' },
                    ],
                    note: '悬停图层或元素可查看它们各自的作用。',
                  },
                })
              }}
              onMouseLeave={hideHelp}
            >
              <Icon name="layers" size={13} /> 图层
            </button>
          </div>
          {leftTab === 'palette' ? <Palette /> : <LayerPanel />}
        </div>

        <div className="stage-area">
          <CanvasStage />
          <ZoomBar />
        </div>

        <Inspector />
      </div>

      <div className="statusbar">
        <span>
          {doc.width} × {doc.height}
        </span>
        <span className="sep" />
        <span>{doc.layers.length} 个图层</span>
        <span className="sep" />
        <span>{doc.layers.reduce((a, l) => a + l.nodes.length, 0)} 个元素</span>
        {selectedInfo && (
          <>
            <span className="sep" />
            <span style={{ color: 'var(--accent)' }}>
              {selectedInfo.count > 1 ? (
                <>已选 {selectedInfo.count} 个元素</>
              ) : (
                <>
                  已选 {selectedInfo.name} · {Math.round(selectedInfo.w)} × {Math.round(selectedInfo.h)} @ (
                  {Math.round(selectedInfo.x)},{Math.round(selectedInfo.y)})
                </>
              )}
            </span>
          </>
        )}
        <span style={{ flex: 1 }} />
        {saveStatusLabel === 'error' && <span style={{ color: 'var(--danger)' }}>保存失败:{saveError}</span>}
        <span>{Math.round(zoom * 100)}%</span>
        <span className="sep" />
        <span>空格拖动 · ⌘滚轮缩放</span>
      </div>

      {showDs && (
        <DatasetsDialog
          onClose={() => setShowDs(false)}
          onChanged={async () => {
            const ds = await api.listDatasets()
            setDatasets(ds.items)
          }}
        />
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}

/* ------------------------------------------------------------------ */

function ZoomBar() {
  const zoom = useEditor((s) => s.zoom)
  const setZoom = useEditor((s) => s.setZoom)
  return (
    <div className="zoom-bar">
      <button className="icon-btn" title="缩小" onClick={() => setZoom(zoom / 1.2)}>
        <Icon name="minus" size={13} />
      </button>
      <button
        className="val"
        title="点击重置为 100%"
        style={{ background: 'none', border: 'none', cursor: 'pointer' }}
        onClick={() => setZoom(1, { x: window.innerWidth / 2, y: window.innerHeight / 2 })}
      >
        {Math.round(zoom * 100)}%
      </button>
      <button className="icon-btn" title="放大" onClick={() => setZoom(zoom * 1.2)}>
        <Icon name="plus" size={13} />
      </button>
      <span className="sep" />
      <button className="icon-btn" title="适应屏幕 ⌘0" onClick={() => window.dispatchEvent(new Event('datav:fit'))}>
        <Icon name="fit" size={13} />
      </button>
    </div>
  )
}
