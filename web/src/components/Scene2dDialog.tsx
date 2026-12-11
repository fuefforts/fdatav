import { useEffect, useMemo, useState } from 'react'
import type { Scene2dMeta, ScreenDoc } from '../types'
import { api } from '../api'
import { Icon } from './Icons'

/**
 * 2D 场景选择器：组件库点「2D 场景」时弹出。
 *  - 列出本地场景库（带缩略图），点一个就整块嵌入画布
 *  - 顶部可以粘贴 2d.le5le.com 链接 / 场景 ID 现场拉一个
 */
export function Scene2dDialog({
  onClose,
  onPick,
}: {
  onClose: () => void
  onPick: (picked: { id: string; name: string; doc: ScreenDoc }) => void
}) {
  const [items, setItems] = useState<Scene2dMeta[]>([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [addUrl, setAddUrl] = useState('')
  const [adding, setAdding] = useState(false)
  const [picking, setPicking] = useState<string | null>(null)
  const [err, setErr] = useState('')

  const load = async () => {
    try {
      const res = await api.listScenes2d('', 300)
      setItems(res.items)
      setErr('')
    } catch (e: any) {
      setErr(e.message || '场景库读取失败')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const filtered = useMemo(() => {
    const kw = q.trim().toLowerCase()
    if (!kw) return items
    return items.filter((it) => it.name.toLowerCase().includes(kw) || (it.category || '').toLowerCase().includes(kw))
  }, [items, q])

  const pick = async (it: Scene2dMeta) => {
    setPicking(it.id)
    setErr('')
    try {
      const data = await api.getScene2dDoc(it.id)
      onPick({ id: it.id, name: data.name || it.name, doc: data.doc })
    } catch (e: any) {
      setErr(e.message || '场景加载失败')
      setPicking(null)
    }
  }

  const add = async () => {
    const raw = addUrl.trim()
    if (!raw) return
    setAdding(true)
    setErr('')
    try {
      const meta = await api.addScene2d(raw)
      setAddUrl('')
      await load()
      setQ(meta.name)
      const list = await api.listScenes2d(meta.name, 20)
      const hit = list.items.find((x) => x.id === meta.id)
      if (hit) await pick(hit)
    } catch (e: any) {
      setErr(e.message || '添加失败')
    } finally {
      setAdding(false)
    }
  }

  return (
    <div className="modal-mask" onClick={() => !picking && onClose()}>
      <div className="modal scene2d-modal" onClick={(e) => e.stopPropagation()} style={{ width: 920 }}>
        <div className="modal-head">
          <h3>
            <Icon name="layers" size={15} /> 选择 2D 场景
          </h3>
          <button className="btn ghost icon" onClick={onClose} title="关闭">
            <Icon name="close" size={14} />
          </button>
        </div>

        <div className="modal-body" style={{ maxHeight: '70vh', overflow: 'auto' }}>
          <div className="row" style={{ gap: 8, marginBottom: 12 }}>
            <input
              className="input"
              placeholder="搜索本地 2D 场景"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              style={{ maxWidth: 260 }}
            />
            <div style={{ flex: 1 }} />
            <input
              className="input"
              placeholder="粘贴 2d.le5le.com 链接 / 场景 ID，现场拉一个"
              value={addUrl}
              onChange={(e) => setAddUrl(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && add()}
              style={{ maxWidth: 360 }}
            />
            <button className="btn sm" onClick={add} disabled={adding || !addUrl.trim()}>
              <Icon name="plus" size={12} /> {adding ? '拉取中…' : '拉取'}
            </button>
          </div>

          {err && <div className="error-text" style={{ marginBottom: 10 }}>{err}</div>}

          {loading ? (
            <div className="loading-page">
              <div className="spinner" /> 正在读取本地场景库…
            </div>
          ) : filtered.length === 0 ? (
            <div className="hint" style={{ padding: 24 }}>
              没有匹配的场景。可以粘贴 2d.le5le.com 的作品链接现场拉一个，或去「素材市场 → 2D 场景」同步整个库。
            </div>
          ) : (
            <div className="scene2d-grid">
              {filtered.map((it) => (
                <button
                  key={it.id}
                  className={`scene2d-card ${picking === it.id ? 'busy' : ''}`}
                  onClick={() => pick(it)}
                  disabled={!!picking}
                  title={it.name}
                >
                  <div className="scene2d-thumb">
                    {it.preview ? <img src={it.preview} alt={it.name} loading="lazy" /> : <div className="thumb-empty" />}
                    {picking === it.id && <div className="scene2d-mask">载入中…</div>}
                  </div>
                  <div className="scene2d-name">{it.name}</div>
                  <div className="scene2d-meta">
                    {it.width}×{it.height} · {it.nodes} 元素
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="modal-foot">
          <span className="hint" style={{ marginRight: 'auto' }}>
            点一个场景直接嵌入画布，之后可在右侧属性里换场景 / 调缩放方式
          </span>
          <button className="btn" onClick={onClose}>
            取消
          </button>
        </div>
      </div>
    </div>
  )
}
