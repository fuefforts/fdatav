import { useEffect, useState } from 'react'
import type { ScreenMeta } from '../types'
import { api } from '../api'
import { goEditor, goMarket, goView } from '../router'
import { Icon } from '../components/Icons'
import { DatasetsDialog } from '../components/DatasetsDialog'

const PRESETS = [
  { label: '1920 × 1080 · 16:9', w: 1920, h: 1080 },
  { label: '2560 × 1440 · 2K', w: 2560, h: 1440 },
  { label: '3840 × 2160 · 4K', w: 3840, h: 2160 },
  { label: '1080 × 1920 · 竖屏', w: 1080, h: 1920 },
  { label: '1920 × 720 · 超宽', w: 1920, h: 720 },
]

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  if (diff < 60_000) return '刚刚'
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`
  const d = new Date(iso)
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`
}

export function ScreenListPage() {
  const [screens, setScreens] = useState<ScreenMeta[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showNew, setShowNew] = useState(false)
  const [showDs, setShowDs] = useState(false)
  const [creating, setCreating] = useState(false)
  const [showImport, setShowImport] = useState(false)
  const [importUrl, setImportUrl] = useState('')
  const [importing, setImporting] = useState(false)
  const [importError, setImportError] = useState('')
  const [form, setForm] = useState({ name: '', w: 1920, h: 1080, template: 'blank' as 'blank' | 'demo' })

  const importScene = async () => {
    const raw = importUrl.trim()
    if (!raw) return
    const m = /[?&]id=([A-Za-z0-9_-]+)/.exec(raw)
    const id = m ? m[1] : raw.replace(/\/$/, '')
    if (!/^[A-Za-z0-9_-]{8,}$/.test(id)) {
      setImportError('没认出场景 ID，请粘贴完整地址或 36 位 ID')
      return
    }
    setImporting(true)
    setImportError('')
    try {
      const res = await api.applyMarketTemplate(id)
      setShowImport(false)
      setImportUrl('')
      goEditor(res.id)
    } catch (err: any) {
      setImportError(err.message || '导入失败')
    } finally {
      setImporting(false)
    }
  }

  const refresh = async () => {
    try {
      const res = await api.listScreens()
      setScreens(res.items)
      setError('')
    } catch (err: any) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    refresh()
  }, [])

  const create = async () => {
    setCreating(true)
    try {
      const res = await api.createScreen({
        name: form.name.trim() || '未命名大屏',
        width: form.w,
        height: form.h,
        template: form.template,
      })
      goEditor(res.id)
    } catch (err: any) {
      setError(err.message)
      setCreating(false)
    }
  }

  const duplicate = async (id: string) => {
    await api.duplicateScreen(id)
    refresh()
  }

  const remove = async (s: ScreenMeta) => {
    if (!confirm(`确定删除「${s.name}」?此操作不可撤销。`)) return
    await api.deleteScreen(s.id)
    refresh()
  }

  return (
    <div className="list-page">
      <div className="list-header">
        <div className="brand">
          <div className="logo" />
          <span>DataV Studio</span>
        </div>
        <div style={{ flex: 1 }}>
          <h1>我的大屏</h1>
          <div className="sub">基于 Canvas 自绘引擎的可配置可视化大屏 · 共 {screens.length} 个</div>
        </div>
        <button className="btn" onClick={goMarket}>
          <Icon name="image" size={14} /> 素材市场
        </button>
        <button className="btn" onClick={() => setShowImport((v) => !v)}>
          <Icon name="external" size={14} /> 从 2D 导入
        </button>
        <button className="btn" onClick={() => setShowDs(true)}>
          <Icon name="database" size={14} /> 数据源
        </button>
        <button className="btn primary" onClick={() => setShowNew(true)}>
          <Icon name="plus" size={14} /> 新建大屏
        </button>
      </div>

      {showImport && (
        <div className="modal-mask" onClick={() => !importing && setShowImport(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ width: 560 }}>
            <div className="modal-head">
              <h3>从 le5le 2D 场景导入</h3>
              <button className="btn ghost icon" onClick={() => !importing && setShowImport(false)}>
                <Icon name="close" size={14} />
              </button>
            </div>
            <div className="modal-body">
              <p style={{ color: 'var(--sub)', fontSize: 12, marginTop: 0, lineHeight: 1.7 }}>
                粘贴 2d.le5le.com 的作品地址（形如 <code>https://2d.le5le.com/?id=01840e78-…</code>），
                或者直接填场景 ID。会把它转成我们的大屏文档并打开编辑器。
              </p>
              <input
                className="input"
                autoFocus
                placeholder="https://2d.le5le.com/?id=…  或  01840e78-7c40-70d4-804b-9402de84d2eb"
                value={importUrl}
                onChange={(e) => setImportUrl(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && importScene()}
              />
              {importError && <div className="error-text" style={{ marginTop: 10 }}>{importError}</div>}
            </div>
            <div className="modal-foot">
              <button className="btn" onClick={() => setShowImport(false)} disabled={importing}>
                取消
              </button>
              <button className="btn primary" onClick={importScene} disabled={importing || !importUrl.trim()}>
                {importing ? '正在转换…' : '导入并打开'}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="list-body">
        {error && <div className="error-text" style={{ marginBottom: 16 }}>{error}</div>}
        {loading ? (
          <div className="loading-page">
            <div className="spinner" />
            正在连接本地数据库…
          </div>
        ) : (
          <div className="card-grid">
            {screens.map((s) => (
              <div className="screen-card" key={s.id} onClick={() => goEditor(s.id)}>
                <div className="screen-thumb">
                  {s.thumbnail ? (
                    <img src={s.thumbnail} alt={s.name} />
                  ) : (
                    <div className="placeholder">
                      <Icon name="fullscreen" size={26} />
                      <span>暂无缩略图</span>
                    </div>
                  )}
                  <span className="badge">
                    {s.width} × {s.height}
                  </span>
                </div>
                <div className="screen-meta">
                  <div className="name">{s.name}</div>
                  <div className="time">{relativeTime(s.updatedAt)}</div>
                </div>
                <div className="screen-meta" style={{ paddingTop: 0, fontSize: 11, color: 'var(--text-3)' }}>
                  {s.layerCount} 个图层 · {s.nodeCount} 个元素 · v{s.version}
                </div>
                <div className="card-actions" onClick={(e) => e.stopPropagation()}>
                  <button className="btn sm" onClick={() => goEditor(s.id)}>
                    <Icon name="settings" size={12} /> 编辑
                  </button>
                  <button className="btn sm" onClick={() => goView(s.id)}>
                    <Icon name="play" size={12} /> 预览
                  </button>
                  <button className="btn sm icon" title="复制" onClick={() => duplicate(s.id)}>
                    <Icon name="copy" size={12} />
                  </button>
                  <button className="btn sm icon danger" title="删除" onClick={() => remove(s)}>
                    <Icon name="trash" size={12} />
                  </button>
                </div>
              </div>
            ))}

            <div className="new-card" onClick={() => setShowNew(true)}>
              <Icon name="plus" size={28} />
              <span>新建大屏</span>
              <span style={{ fontSize: 11, opacity: 0.6 }}>1920×1080 起,支持 4K / 竖屏</span>
            </div>
          </div>
        )}
      </div>

      {showNew && (
        <div className="modal-mask" onMouseDown={(e) => e.target === e.currentTarget && setShowNew(false)}>
          <div className="modal sm">
            <div className="modal-head">
              <Icon name="plus" size={18} />
              <h3>新建大屏</h3>
              <button className="icon-btn" onClick={() => setShowNew(false)}>
                <Icon name="close" size={16} />
              </button>
            </div>
            <div className="modal-body">
              <div className="field-row">
                <label>名称</label>
                <input
                  className="input"
                  autoFocus
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="例如:智慧园区运营中心"
                  onKeyDown={(e) => e.key === 'Enter' && create()}
                />
              </div>
              <div className="field-row">
                <label>画布尺寸</label>
                <select
                  className="select"
                  value={`${form.w}x${form.h}`}
                  onChange={(e) => {
                    const [w, h] = e.target.value.split('x').map(Number)
                    setForm({ ...form, w, h })
                  }}
                >
                  {PRESETS.map((p) => (
                    <option key={p.label} value={`${p.w}x${p.h}`}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field-row">
                <label>初始内容</label>
                <select
                  className="select"
                  value={form.template}
                  onChange={(e) => setForm({ ...form, template: e.target.value as any })}
                >
                  <option value="blank">空白画布(带 3 个图层)</option>
                  <option value="demo">套用示例大屏布局</option>
                </select>
              </div>
              <div className="hint" style={{ marginTop: 10 }}>
                创建后进入编辑器,左侧拖拽组件到画布,图层与数据都是可配置的。
              </div>
            </div>
            <div className="modal-foot">
              <button className="btn" onClick={() => setShowNew(false)}>
                取消
              </button>
              <button className="btn primary" onClick={create} disabled={creating}>
                {creating ? '创建中…' : '创建并编辑'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showDs && <DatasetsDialog onClose={() => setShowDs(false)} onChanged={refresh} />}
    </div>
  )
}
