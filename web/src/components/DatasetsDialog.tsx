import { useEffect, useState } from 'react'
import type { DataFrame, Dataset } from '../types'
import { api } from '../api'
import { Icon } from './Icons'

interface Props {
  onClose: () => void
  onChanged: () => void
}

const BLANK = { name: '', description: '', sql: 'SELECT * FROM traffic_hourly ORDER BY hour LIMIT 100', type: 'sql' as const }

export function DatasetsDialog({ onClose, onChanged }: Props) {
  const [items, setItems] = useState<Dataset[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [form, setForm] = useState<{ name: string; description: string; sql: string; type: 'sql' | 'sim' }>({ name: '', description: '', sql: '', type: 'sql' })
  const [preview, setPreview] = useState<DataFrame | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [tables, setTables] = useState<{ name: string; rows: number; columns: { name: string; type: string }[] }[]>([])
  const [showTables, setShowTables] = useState(false)

  const load = async () => {
    try {
      const res = await api.listDatasets()
      setItems(res.items)
      return res.items
    } catch (err: any) {
      setError(err.message)
      return []
    }
  }

  useEffect(() => {
    load().then((list) => {
      if (list.length) select(list[0])
    })
    api.listTables().then((r) => setTables(r.items)).catch(() => {})
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const select = (ds: Dataset) => {
    setSelectedId(ds.id)
    setForm({
      name: ds.name,
      description: ds.description || '',
      sql: ds.sql || '',
      type: ds.type,
    })
    setPreview(null)
    setError('')
    if (ds.type === 'sql' && ds.sql) runSql(ds.sql)
  }

  const runSql = async (sql: string) => {
    if (!sql.trim()) return
    setBusy(true)
    setError('')
    try {
      const frame = await api.query(sql)
      setPreview(frame)
    } catch (err: any) {
      setError(err.message)
      setPreview(null)
    } finally {
      setBusy(false)
    }
  }

  const save = async () => {
    if (!form.name.trim()) {
      setError('请填写数据集名称')
      return
    }
    setBusy(true)
    setError('')
    try {
      if (selectedId) {
        await api.updateDataset(selectedId, { ...form })
      } else {
        await api.createDataset({ ...form })
      }
      const list = await load()
      onChanged()
      const found = list.find((d) => d.name === form.name)
      if (found) select(found)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!selectedId) return
    if (!confirm('确定删除这个数据集?引用它的大屏组件会变成空数据。')) return
    setBusy(true)
    try {
      await api.deleteDataset(selectedId)
      const list = await load()
      onChanged()
      setSelectedId(null)
      setForm({ ...BLANK })
      setPreview(null)
      if (list.length) select(list[0])
    } catch (err: any) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const isSim = items.find((d) => d.id === selectedId)?.type === 'sim'

  return (
    <div className="modal-mask" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-head">
          <Icon name="database" size={18} />
          <h3>数据源管理</h3>
          <span className="chip">本地 SQLite</span>
          <button className="icon-btn" onClick={onClose}>
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="modal-body">
          <div className="ds-layout">
            <div>
              <button
                className="btn sm"
                style={{ width: '100%', marginBottom: 8 }}
                onClick={() => {
                  setSelectedId(null)
                  setForm({ ...BLANK })
                  setPreview(null)
                  setError('')
                }}
              >
                <Icon name="plus" size={13} /> 新建数据集
              </button>
              <div className="ds-list">
                {items.map((ds) => (
                  <div
                    key={ds.id}
                    className={`ds-item ${ds.id === selectedId ? 'active' : ''}`}
                    onClick={() => select(ds)}
                  >
                    <div className="n">
                      {ds.name}
                      {ds.type === 'sim' && <span className="chip" style={{ marginLeft: 6, height: 16, fontSize: 9 }}>模拟</span>}
                    </div>
                    <div className="d">{ds.description || ds.id}</div>
                  </div>
                ))}
              </div>
            </div>

            <div style={{ minWidth: 0 }}>
              <div className="field-row">
                <label>名称</label>
                <input
                  className="input"
                  value={form.name}
                  disabled={isSim}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="例如:园区分时通行量"
                />
              </div>
              <div className="field-row">
                <label>说明</label>
                <input
                  className="input"
                  value={form.description}
                  disabled={isSim}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="这条数据是干什么用的"
                />
              </div>

              {isSim ? (
                <div className="error-text" style={{ color: 'var(--text-2)', background: 'rgba(46,155,255,0.06)', borderColor: 'var(--line-2)' }}>
                  这是一个内置模拟数据集(type = sim),由服务端随机游走生成,用于演示实时刷新。只读,不可编辑 SQL。
                </div>
              ) : (
                <>
                  <div className="field-row wide" style={{ marginTop: 8 }}>
                    <label style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>SQL(只允许 SELECT / WITH)</span>
                      <button className="btn sm ghost" onClick={() => setShowTables((v) => !v)}>
                        <Icon name="table" size={12} /> 表结构
                      </button>
                    </label>
                    <textarea
                      className="textarea"
                      rows={5}
                      value={form.sql}
                      onChange={(e) => setForm({ ...form, sql: e.target.value })}
                      spellCheck={false}
                    />
                  </div>

                  {showTables && (
                    <div className="data-preview" style={{ marginBottom: 10 }}>
                      <div className="scroll" style={{ maxHeight: 130 }}>
                        {tables.map((t) => (
                          <div
                            key={t.name}
                            style={{ padding: '5px 8px', borderBottom: '1px solid var(--line)', cursor: 'pointer' }}
                            onClick={() => setForm({ ...form, sql: `SELECT * FROM ${t.name} LIMIT 100` })}
                            title={`${t.rows} 行 · 点击生成查询`}
                          >
                            <b style={{ color: 'var(--cyan)', fontSize: 11 }}>{t.name}</b>
                            <span style={{ color: 'var(--text-3)', marginLeft: 8, fontSize: 10 }}>{t.rows} 行</span>
                            <div style={{ color: 'var(--text-3)', fontSize: 10, marginTop: 2 }}>
                              {t.columns.map((c) => c.name).join(' · ')}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="row" style={{ marginBottom: 10 }}>
                    <button className="btn sm" onClick={() => runSql(form.sql)} disabled={busy}>
                      <Icon name="play" size={12} /> 试运行
                    </button>
                    <button className="btn sm primary" onClick={save} disabled={busy}>
                      <Icon name="save" size={12} /> {selectedId ? '保存修改' : '创建数据集'}
                    </button>
                    {selectedId && (
                      <button className="btn sm danger" onClick={remove} disabled={busy} style={{ marginLeft: 'auto' }}>
                        <Icon name="trash" size={12} /> 删除
                      </button>
                    )}
                  </div>
                </>
              )}

              {error && <div className="error-text">{error}</div>}

              {preview && (
                <div style={{ marginTop: 8 }}>
                  <div className="section-title">
                    <span>结果预览 · {preview.rows.length} 行 / {preview.columns.length} 列</span>
                  </div>
                  <div className="data-preview">
                    <div className="scroll">
                      <table>
                        <thead>
                          <tr>
                            {preview.columns.map((c) => (
                              <th key={c.key}>
                                {c.label}
                                <span style={{ opacity: 0.5, marginLeft: 4 }}>{c.type === 'number' ? '#' : 'T'}</span>
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {preview.rows.slice(0, 20).map((row, i) => (
                            <tr key={i}>
                              {preview.columns.map((c) => (
                                <td key={c.key}>{String(row[c.key] ?? '')}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="modal-foot">
          <button className="btn" onClick={onClose}>
            关闭
          </button>
        </div>
      </div>
    </div>
  )
}
