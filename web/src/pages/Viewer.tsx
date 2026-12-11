import { useEffect, useState } from 'react'
import { useEditor } from '../store/editor'
import { api } from '../api'
import { CanvasStage } from '../components/CanvasStage'
import { Icon } from '../components/Icons'
import { goEditor, goList, publishUrl } from '../router'
import { useSceneData } from '../hooks/useSceneData'

export function ViewerPage({ id, bare = false }: { id: string; bare?: boolean }) {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [full, setFull] = useState(false)
  // 发布页默认拉伸铺满（不留边、不裁切）；?fill=contain 完整显示，?fill=cover 裁切铺满
  const fitMode: 'fit' | 'cover' | 'stretch' = (() => {
    try {
      const f = new URLSearchParams(location.search).get('fill')
      if (f === 'contain' || f === 'fit') return 'fit'
      if (f === 'cover') return 'cover'
      if (f === 'stretch') return 'stretch'
    } catch {
      /* ignore */
    }
    return bare ? 'stretch' : 'fit'
  })()
  const [copied, setCopied] = useState(false)
  const doc = useEditor((s) => s.doc)
  const loaded = useEditor((s) => s.loaded)
  const loadDoc = useEditor((s) => s.loadDoc)

  useSceneData(loaded ? doc : null)

  useEffect(() => {
    let cancelled = false
    api
      .getScreen(id)
      .then((screen) => {
        if (cancelled) return
        loadDoc(screen.id, screen.doc, screen.version)
        document.title = screen.name
      })
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [id, loadDoc])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (document.fullscreenElement) document.exitFullscreen()
        else if (!bare) goList()
      }
      if (e.key.toLowerCase() === 'f') toggleFull()
    }
    window.addEventListener('keydown', onKey)
    const onFs = () => setFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', onFs)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('fullscreenchange', onFs)
    }
  }, [bare])

  const copyPublish = async () => {
    const url = publishUrl(id)
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      window.prompt('复制发布链接', url)
    }
  }

  const toggleFull = () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {})
    else document.exitFullscreen?.()
  }

  if (loading) {
    return (
      <div className="loading-page" style={{ background: '#000' }}>
        <div className="spinner" />
        正在载入大屏…
      </div>
    )
  }
  if (error) {
    return (
      <div className="loading-page" style={{ background: '#000' }}>
        <div>{error}</div>
        <button className="btn" onClick={goList}>
          返回
        </button>
      </div>
    )
  }

  return (
    <div className="viewer">
      <CanvasStage editor={false} fitMode={fitMode} />
      {!bare && (
        <div style={{ position: 'fixed', top: 16, right: 16, display: 'flex', gap: 8, zIndex: 50 }}>
          <button className="btn sm" onClick={copyPublish} title="复制发布链接（打开就是纯预览，不带按钮）">
            <Icon name="external" size={13} /> {copied ? '已复制' : '发布'}
          </button>
          <button className="btn sm" onClick={toggleFull} title="全屏 F">
            <Icon name="fullscreen" size={13} /> {full ? '退出全屏' : '全屏'}
          </button>
          <button className="btn sm" onClick={() => goEditor(id)} title="进入编辑器">
            <Icon name="settings" size={13} /> 编辑
          </button>
          <button className="btn sm" onClick={goList} title="返回列表 Esc">
            <Icon name="close" size={13} />
          </button>
        </div>
      )}
      {!bare && (
        <div className="viewer-info">
          {doc.name} · {doc.width} × {doc.height}
        </div>
      )}
    </div>
  )
}
