import { useMemo, useState } from 'react'
import { useEditor } from '../store/editor'
import { Icon, KindIcon } from './Icons'
import { IconButton } from './ui'
import { useHelp } from '../store/help'
import { layerHelp, nodeHelp } from '../lib/helpContent'
import type { SceneNode } from '../types'

export function LayerPanel() {
  const doc = useEditor((s) => s.doc)
  const selectedIds = useEditor((s) => s.selectedIds)
  const activeLayerId = useEditor((s) => s.activeLayerId)
  const hoverId = useEditor((s) => s.hoverId)
  const select = useEditor((s) => s.select)
  const setActiveLayer = useEditor((s) => s.setActiveLayer)
  const updateLayer = useEditor((s) => s.updateLayer)
  const addLayer = useEditor((s) => s.addLayer)
  const deleteLayer = useEditor((s) => s.deleteLayer)
  const clearLayer = useEditor((s) => s.clearLayer)
  const moveLayer = useEditor((s) => s.moveLayer)
  const updateNodes = useEditor((s) => s.updateNodes)
  const setHover = useEditor((s) => s.setHover)
  const datasets = useEditor((s) => s.datasets)
  const showHelp = useHelp((s) => s.show)
  const hideHelp = useHelp((s) => s.hide)

  const [renamingLayer, setRenamingLayer] = useState<string | null>(null)
  const [renamingNode, setRenamingNode] = useState<string | null>(null)
  /** 折叠起来的组（默认展开，才能看到「组」里到底有什么） */
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const toggleCollapsed = (id: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })

  const activeLayer = doc.layers.find((l) => l.id === activeLayerId) || doc.layers[doc.layers.length - 1]

  /** 元素列表：顶层元素在上，组可展开成子元素（缩进一层） */
  const nodeRows = useMemo(() => {
    const out: { node: SceneNode; depth: number; parent: SceneNode | null }[] = []
    const walk = (nodes: SceneNode[], depth: number, parent: SceneNode | null) => {
      for (const n of [...nodes].reverse()) {
        out.push({ node: n, depth, parent })
        if (n.kind === 'group' && n.children?.length && !collapsed.has(n.id)) {
          walk(n.children, depth + 1, n)
        }
      }
    }
    if (activeLayer) walk(activeLayer.nodes, 0, null)
    return out
  }, [activeLayer, collapsed, doc])

  return (
    <div className="panel-body">
      <div className="section" style={{ paddingBottom: 8 }}>
        <div className="section-title">
          <span>图层 {doc.layers.length}</span>
          <div className="actions">
            <IconButton icon="plus" title="新建图层" onClick={() => addLayer()} />
            <IconButton
              icon="minus"
              title="清空本层元素（可撤销）"
              onClick={() => {
                if (activeLayer) clearLayer(activeLayer.id)
              }}
            />
            <IconButton
              icon="trash"
              title="删除当前图层"
              onClick={() => {
                if (activeLayer && doc.layers.length > 1) deleteLayer(activeLayer.id)
              }}
            />
          </div>
        </div>

        <div className="layer-list">
          {[...doc.layers].reverse().map((layer) => {
            const index = doc.layers.indexOf(layer)
            const isActive = layer.id === (activeLayer?.id ?? '')
            return (
              <div
                key={layer.id}
                className={`layer-item ${isActive ? 'active' : ''}`}
                onClick={() => setActiveLayer(layer.id)}
                onDoubleClick={() => setRenamingLayer(layer.id)}
                onMouseEnter={(e) =>
                  showHelp({
                    el: e.currentTarget,
                    content: layerHelp(layer, index, doc.layers.length),
                    delay: 320,
                    origin: 'layer',
                  })
                }
                onMouseLeave={hideHelp}
              >
                <IconButton
                  icon={layer.visible ? 'eye' : 'eyeOff'}
                  size={13}
                  className={layer.visible ? '' : 'off'}
                  onClick={() => updateLayer(layer.id, { visible: !layer.visible })}
                />
                <IconButton
                  icon={layer.locked ? 'lock' : 'unlock'}
                  size={13}
                  active={layer.locked}
                  onClick={() => updateLayer(layer.id, { locked: !layer.locked })}
                />
                {renamingLayer === layer.id ? (
                  <input
                    className="input"
                    autoFocus
                    style={{ height: 22, fontSize: 12 }}
                    defaultValue={layer.name}
                    onClick={(e) => e.stopPropagation()}
                    onBlur={(e) => {
                      updateLayer(layer.id, { name: e.target.value || layer.name })
                      setRenamingLayer(null)
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                      if (e.key === 'Escape') setRenamingLayer(null)
                    }}
                  />
                ) : (
                  <span className="name">{layer.name}</span>
                )}
                <span className="count">{layer.nodes.length}</span>
                <div style={{ display: 'flex' }} onClick={(e) => e.stopPropagation()}>
                  <IconButton
                    icon="chevronUp"
                    size={12}
                    title="上移图层"
                    onClick={() => moveLayer(layer.id, 1)}
                  />
                  <IconButton
                    icon="chevronDown"
                    size={12}
                    title="下移图层"
                    onClick={() => moveLayer(layer.id, -1)}
                  />
                </div>
              </div>
            )
          })}
        </div>
      </div>

      <div className="section" style={{ paddingTop: 8 }}>
        <div className="section-title">
          <span>{activeLayer?.name ?? '未选择图层'} · 元素</span>
        </div>

        {activeLayer?.locked && (
          <div className="hint" style={{ marginBottom: 6 }}>
            <Icon name="lock" size={11} /> 图层已锁定,元素不可选中
          </div>
        )}

        <div className="node-list">
          {nodeRows.map(({ node, depth, parent }) => {
            const selected = selectedIds.includes(node.id)
            const isGroup = node.kind === 'group' && (node.children?.length ?? 0) > 0
            const open = !collapsed.has(node.id)
            return (
              <div
                key={node.id}
                className={`node-item depth-${Math.min(depth, 3)} ${selected ? 'selected' : ''} ${
                  hoverId === node.id ? 'hover' : ''
                }`}
                style={{ paddingLeft: 8 + depth * 14 }}
                title={depth > 0 ? `${parent?.name ?? ''} › ${node.name}` : node.name}
                onClick={(e) => select([node.id], e.shiftKey || e.metaKey ? 'toggle' : 'replace')}
                onDoubleClick={() => setRenamingNode(node.id)}
                onMouseEnter={(e) => {
                  setHover(node.id)
                  showHelp({
                    el: e.currentTarget,
                    content: nodeHelp(node, {
                      layerName: activeLayer?.name,
                      datasets,
                      parentName: parent?.name,
                    }),
                    delay: 380,
                    origin: 'layer',
                  })
                }}
                onMouseLeave={() => {
                  setHover(null)
                  hideHelp()
                }}
              >
                {isGroup ? (
                  <button
                    type="button"
                    className={`node-caret ${open ? 'open' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation()
                      toggleCollapsed(node.id)
                    }}
                    title={open ? '收起组内元素' : '展开组内元素'}
                  >
                    <Icon name="chevronRight" size={10} />
                  </button>
                ) : (
                  depth > 0 && <span className="node-caret-spacer" />
                )}
                <span className="kind">
                  <KindIcon kind={node.kind} size={12} />
                </span>
                {renamingNode === node.id ? (
                  <input
                    className="input"
                    autoFocus
                    style={{ height: 20, fontSize: 11 }}
                    defaultValue={node.name}
                    onClick={(e) => e.stopPropagation()}
                    onBlur={(e) => {
                      updateNodes([node.id], (n) => {
                        n.name = e.target.value || n.name
                      })
                      setRenamingNode(null)
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                      if (e.key === 'Escape') setRenamingNode(null)
                    }}
                  />
                ) : (
                  <span className="name" style={{ opacity: node.visible ? 1 : 0.4 }}>
                    {node.name}
                    {node.kind === 'group' && ` (${node.children?.length ?? 0})`}
                  </span>
                )}
                <IconButton
                  icon={node.visible ? 'eye' : 'eyeOff'}
                  size={12}
                  className={`eye ${node.visible ? '' : 'off'}`}
                  onClick={() => updateNodes([node.id], (n) => (n.visible = !n.visible))}
                />
              </div>
            )
          })}
          {!nodeRows.length && (
            <div className="hint" style={{ padding: '8px 6px' }}>
              这个图层还没有元素。左侧「组件」里点一个加到画布。
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
