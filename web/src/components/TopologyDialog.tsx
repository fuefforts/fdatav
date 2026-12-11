import { useEffect, useState } from 'react'
import type { SceneNode } from '../types'
import { useEditor } from '../store/editor'
import type { TopoLink, TopoNode } from '../engine/nodes/extra'
import { defaultProps } from '../engine/registry'
import { Icon } from './Icons'
import { AssetPicker } from './AssetPicker'

/**
 * 拓扑结构编辑器：不用手写 JSON，直接在弹窗里维护节点与连线。
 * 改动通过 updateProps 写回文档，属性面板里还是那份 JSON。
 */

const NODE_TYPES = [
  { value: 'server', label: '服务器 / 机柜' },
  { value: 'core', label: '核心设备' },
  { value: 'db', label: '数据库' },
  { value: 'cloud', label: '云 / 外部' },
  { value: 'ap', label: '无线 AP' },
  { value: 'square', label: '方形' },
  { value: 'hex', label: '六边形' },
  { value: 'diamond', label: '菱形' },
  { value: 'circle', label: '圆形' },
]

const STATUSES = [
  { value: 'ok', label: '正常' },
  { value: 'warn', label: '告警' },
  { value: 'error', label: '故障' },
  { value: 'idle', label: '空闲' },
]

const LABEL_POS = [
  { value: 'bottom', label: '下方' },
  { value: 'top', label: '上方' },
  { value: 'inside', label: '居中' },
  { value: 'left', label: '左侧' },
  { value: 'right', label: '右侧' },
  { value: 'none', label: '不显示' },
]

const uid = () => `n_${Math.random().toString(36).slice(2, 7)}`

export function TopologyDialog({ node, onClose }: { node: SceneNode; onClose: () => void }) {
  const updateProps = useEditor((s) => s.updateProps)
  /** 正在为哪个节点挑图片（下标），null = 没打开素材库 */
  const [pickerFor, setPickerFor] = useState<number | null>(null)
  const nodes: TopoNode[] = Array.isArray(node.props?.nodes) ? node.props.nodes : []
  const links: TopoLink[] = Array.isArray(node.props?.links) ? node.props.links : []

  const patch = (p: Record<string, any>) => updateProps(node.id, p)
  const setNodes = (next: TopoNode[]) => patch({ nodes: next })
  const setLinks = (next: TopoLink[]) => patch({ links: next })

  const updNode = (i: number, p: Partial<TopoNode>) => setNodes(nodes.map((n, k) => (k === i ? { ...n, ...p } : n)))
  const delNode = (i: number) => {
    const id = nodes[i]?.id
    setNodes(nodes.filter((_, k) => k !== i))
    if (id) setLinks(links.filter((l) => l.from !== id && l.to !== id))
  }
  const addNode = () => {
    const id = uid()
    setNodes([
      ...nodes,
      { id, name: `节点 ${nodes.length + 1}`, x: 0.5, y: 0.5, type: 'server', status: 'ok' },
    ])
  }

  const updLink = (i: number, p: Partial<TopoLink>) => setLinks(links.map((l, k) => (k === i ? { ...l, ...p } : l)))
  const delLink = (i: number) => setLinks(links.filter((_, k) => k !== i))
  const addLink = () => {
    if (nodes.length < 2) return
    setLinks([...links, { from: nodes[0].id, to: nodes[1].id, status: 'ok' }])
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // 素材库开着时，Esc 交给素材库自己处理
      if (e.key === 'Escape' && !document.querySelector('[data-asset-picker]')) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const resetSample = () => {
    const d = defaultProps('topology')
    patch({ nodes: d.nodes, links: d.links })
  }

  return (
    <div className="modal-mask" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ width: 'min(980px, 94vw)' }}>
        <div className="modal-head">
          <Icon name="topology" size={18} />
          <h3>拓扑结构</h3>
          <span className="chip">{nodes.length} 个节点</span>
          <span className="chip">{links.length} 条连线</span>
          <button className="icon-btn" onClick={onClose} title="关闭">
            <Icon name="close" size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="hint" style={{ marginBottom: 10 }}>
            坐标 x / y 是 0~1 的相对位置（左上角 0,0，右下角 1,1）。节点可换成自定义图片，连线可改颜色、线宽、箭头。
          </div>

          {/* 节点 */}
          <div className="section-title" style={{ marginTop: 4 }}>
            <span>节点</span>
            <div className="actions">
              <button className="btn sm" onClick={addNode}>
                <Icon name="plus" size={12} /> 添加节点
              </button>
              <button className="btn sm ghost" onClick={() => setNodes([])} disabled={!nodes.length}>
                清空节点
              </button>
            </div>
          </div>

          <div className="topo-grid nodes head">
            <span>名称</span>
            <span>类型</span>
            <span>X</span>
            <span>Y</span>
            <span>状态</span>
            <span>大小</span>
            <span>图片（可选）</span>
            <span />
          </div>

          {nodes.map((n, i) => (
            <div className="topo-grid nodes" key={n.id + '_' + i}>
              <input
                className="input"
                value={n.name ?? ''}
                placeholder="设备名"
                onChange={(e) => updNode(i, { name: e.target.value })}
              />
              <select className="select" value={n.type ?? 'server'} onChange={(e) => updNode(i, { type: e.target.value })}>
                {NODE_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
              <input
                className="input num"
                type="number"
                step="0.01"
                min="0"
                max="1"
                value={Number(n.x ?? 0.5).toFixed(2)}
                onChange={(e) => updNode(i, { x: clamp01(Number(e.target.value)) })}
              />
              <input
                className="input num"
                type="number"
                step="0.01"
                min="0"
                max="1"
                value={Number(n.y ?? 0.5).toFixed(2)}
                onChange={(e) => updNode(i, { y: clamp01(Number(e.target.value)) })}
              />
              <select
                className="select"
                value={n.status ?? 'ok'}
                onChange={(e) => updNode(i, { status: e.target.value })}
              >
                {STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
              <input
                className="input num"
                type="number"
                step="0.1"
                min="0.4"
                max="4"
                value={Number(n.size ?? 1).toFixed(1)}
                onChange={(e) => updNode(i, { size: Number(e.target.value) })}
              />
              <div className="row" style={{ minWidth: 0 }}>
                <input
                  className="input"
                  value={n.image ?? ''}
                  placeholder="/api/assets/…"
                  onChange={(e) => updNode(i, { image: e.target.value })}
                />
                <button className="icon-btn" title="从素材库选图 / 上传 / 导入网址" onClick={() => setPickerFor(i)}>
                  <Icon name="image" size={14} />
                </button>
              </div>
              <button className="icon-btn" onClick={() => delNode(i)} title="删除节点">
                <Icon name="trash" size={13} />
              </button>
            </div>
          ))}
          {nodes.length > 0 && (
            <div className="hint" style={{ marginTop: 2 }}>
              填了图片地址（或上传图片）的节点按图片绘制，类型只在图片加载失败时兜底。
            </div>
          )}
          {!nodes.length && <div className="hint">还没有节点。点「添加节点」开始画，或恢复示例拓扑。</div>}

          {/* 连线 */}
          <div className="section-title" style={{ marginTop: 18 }}>
            <span>连线</span>
            <div className="actions">
              <button className="btn sm" onClick={addLink} disabled={nodes.length < 2}>
                <Icon name="plus" size={12} /> 添加连线
              </button>
              <button className="btn sm ghost" onClick={() => setLinks([])} disabled={!links.length}>
                清空连线
              </button>
            </div>
          </div>

          <div className="topo-grid links head">
            <span>起点</span>
            <span />
            <span>终点</span>
            <span>状态</span>
            <span>标签</span>
            <span />
          </div>

          {links.map((l, i) => (
            <div className="topo-grid links" key={i}>
              <select className="select" value={l.from} onChange={(e) => updLink(i, { from: e.target.value })}>
                {nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name || n.id}
                  </option>
                ))}
              </select>
              <Icon name="chevronRight" size={12} />
              <select className="select" value={l.to} onChange={(e) => updLink(i, { to: e.target.value })}>
                {nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name || n.id}
                  </option>
                ))}
              </select>
              <select
                className="select"
                value={l.status ?? 'ok'}
                onChange={(e) => updLink(i, { status: e.target.value })}
              >
                {STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
              <input
                className="input"
                value={l.label ?? ''}
                placeholder="例如 56 Mpa"
                onChange={(e) => updLink(i, { label: e.target.value })}
              />
              <button className="icon-btn" onClick={() => delLink(i)} title="删除连线">
                <Icon name="trash" size={13} />
              </button>
            </div>
          ))}
          {!links.length && <div className="hint">还没有连线。至少需要两个节点才能连。</div>}

          <div className="row" style={{ marginTop: 16, gap: 8 }}>
            <button className="btn sm ghost" onClick={resetSample}>
              恢复示例拓扑
            </button>
            <button
              className="btn sm ghost"
              onClick={() => {
                setNodes([])
                setLinks([])
              }}
            >
              全部清空
            </button>
          </div>
        </div>

        <div className="modal-foot">
          <button className="btn primary" onClick={onClose}>
            完成
          </button>
        </div>

        {pickerFor !== null && nodes[pickerFor] && (
          <AssetPicker
            title={`选择节点图片 · ${nodes[pickerFor].name || nodes[pickerFor].id}`}
            onPick={(url) => updNode(pickerFor, { image: url })}
            onClose={() => setPickerFor(null)}
          />
        )}
      </div>
    </div>
  )
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0
  return Math.min(1, Math.max(0, Math.round(v * 100) / 100))
}
