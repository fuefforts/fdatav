import { useMemo } from 'react'
import { collectSelected } from '../engine/render'
import type { DataFrame, Paint, SceneNode, Style } from '../types'
import { staticFrame } from '../engine/env'
import { useDataStore } from '../store/data'
import { useEditor } from '../store/editor'
import { Icon, KindIcon } from './Icons'
import {
  ColorField,
  FieldRow,
  IconButton,
  NumberField,
  Section,
  Segmented,
  SelectField,
  SliderField,
  TextField,
  Toggle,
} from './ui'

/* ------------------------------------------------------------------ *
 * 主入口
 * ------------------------------------------------------------------ */

export function Inspector() {
  const selectedIds = useEditor((s) => s.selectedIds)
  const doc = useEditor((s) => s.doc)
  const tab = useEditor((s) => s.inspectorTab)
  const setTab = useEditor((s) => s.setInspectorTab)

  // 组内元素也能被选中（图层面板展开 / Alt 点击），这里递归收集
  const entries = useMemo(() => collectSelected(doc, selectedIds), [doc, selectedIds])
  const nodes = useMemo(() => entries.map((e) => e.node), [entries])

  return (
    <div className="sidebar right">
      <div className="tabs">
        {(
          [
            ['props', '属性'],
            ['style', '样式'],
            ['data', '数据'],
            ['anim', '动效'],
          ] as const
        ).map(([key, label]) => (
          <button key={key} className={`tab ${tab === key ? 'active' : ''}`} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </div>
      <div className="panel-body">
        {nodes.length === 0 ? (
          <EmptyInspector />
        ) : nodes.length === 1 ? (
          <SingleInspector node={nodes[0]} tab={tab} parents={entries[0]?.parents ?? []} />
        ) : (
          <MultiInspector nodes={nodes} tab={tab} />
        )}
      </div>
    </div>
  )
}

function EmptyInspector() {
  const doc = useEditor((s) => s.doc)
  return (
    <div className="inspector-empty">
      <div className="big">
        <Icon name="shapes" size={34} />
      </div>
      <div style={{ marginBottom: 14 }}>未选中任何元素</div>
      <div>
        在左侧组件库点击添加
        <br />
        或直接选中画布上的元素
        <br />
        <kbd>空格</kbd> 拖动画布 · <kbd>⌘ 滚轮</kbd> 缩放
        <br />
        <kbd>⌘ Z</kbd> 撤销 · <kbd>⌘ D</kbd> 复制
        <br />
        <kbd>⌘ G</kbd> 组合 · <kbd>⇧⌘G</kbd> 解组
      </div>
      <div className="divider" />
      <div style={{ textAlign: 'left', fontSize: 11.5, lineHeight: 2 }}>
        <div className="kv">
          <b>画布</b>
          <span>
            {doc.width} × {doc.height}
          </span>
        </div>
        <div className="kv">
          <b>图层</b>
          <span>{doc.layers.length} 个</span>
        </div>
        <div className="kv">
          <b>元素</b>
          <span>{doc.layers.reduce((a, l) => a + l.nodes.length, 0)} 个</span>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ *
 * 单个元素
 * ------------------------------------------------------------------ */

function SingleInspector({
  node,
  tab,
  parents = [],
}: {
  node: SceneNode
  tab: string
  /** 祖先组，由近到远；非空表示这是组内元素 */
  parents?: SceneNode[]
}) {
  const patchNode = useEditor((s) => s.patchNode)
  const updateProps = useEditor((s) => s.updateProps)
  const updateStyle = useEditor((s) => s.updateStyle)
  const updateNodes = useEditor((s) => s.updateNodes)
  const frames = useDataStore((s) => s.frames)
  const datasets = useEditor((s) => s.datasets)
  const align = useEditor((s) => s.align)
  const reorder = useEditor((s) => s.reorder)
  const group = useEditor((s) => s.group)
  const ungroup = useEditor((s) => s.ungroup)

  const frame = useMemo<DataFrame | null>(() => {
    if (node.data?.mode === 'dataset' && node.data.datasetId) return frames[node.data.datasetId] || null
    return staticFrame(node.props?.staticRows)
  }, [node.data, node.props?.staticRows, frames])

  const setGeom = (patch: Partial<SceneNode>) => {
    if (node.kind === 'group' && (patch.w != null || patch.h != null || patch.x != null || patch.y != null)) {
      const w = patch.w ?? node.w
      const h = patch.h ?? node.h
      if (patch.w != null || patch.h != null) {
        useEditor.getState().setBox(node.id, {
          x: patch.x ?? node.x,
          y: patch.y ?? node.y,
          w,
          h,
        })
        return
      }
    }
    patchNode(node.id, patch)
  }

  return (
    <>
      <div className="inspector-head">
        <div className="kind-icon">
          <KindIcon kind={node.kind} size={15} />
        </div>
        <div className="title">
          <input
            value={node.name}
            onChange={(e) => patchNode(node.id, { name: e.target.value })}
            title="元素名称"
          />
          <div className="sub">
            {kindLabel(node.kind)} · {node.id.slice(0, 8)}
          </div>
        </div>
      </div>

      {tab === 'props' && (
        <>
          {parents.length > 0 && (
            <div className="hint" style={{ margin: '0 0 8px' }}>
              <Icon name="group" size={11} /> 组内元素 · 位置相对「{parents[0].name}」；要一起缩放请选中整组（或先解组）
            </div>
          )}
          <Section title="位置与尺寸" actions={<IconButton icon="fit" title="重置旋转" onClick={() => setGeom({ rotation: 0 })} />}>
            <div className="field-grid">
              <div>
                <span className="mini-label">X</span>
                <NumberField value={node.x} onChange={(v) => setGeom({ x: v })} />
              </div>
              <div>
                <span className="mini-label">Y</span>
                <NumberField value={node.y} onChange={(v) => setGeom({ y: v })} />
              </div>
              <div>
                <span className="mini-label">宽 W</span>
                <NumberField value={node.w} min={1} onChange={(v) => setGeom({ w: v })} />
              </div>
              <div>
                <span className="mini-label">高 H</span>
                <NumberField value={node.h} min={1} onChange={(v) => setGeom({ h: v })} />
              </div>
              <div>
                <span className="mini-label">旋转 °</span>
                <NumberField value={node.rotation} onChange={(v) => setGeom({ rotation: v })} />
              </div>
              <div>
                <span className="mini-label">不透明度</span>
                <NumberField
                  value={Math.round(node.opacity * 100)}
                  min={0}
                  max={100}
                  suffix="%"
                  onChange={(v) => setGeom({ opacity: v / 100 })}
                />
              </div>
            </div>

            <div className="divider" />
            <div className="row" style={{ flexWrap: 'wrap', gap: 4 }}>
              {[
                ['alignLeft', '左', () => align('left')],
                ['alignCenter', '中', () => align('hcenter')],
                ['alignRight', '右', () => align('right')],
                ['alignTop', '上', () => align('top')],
                ['alignVCenter', '中', () => align('vcenter')],
                ['alignBottom', '下', () => align('bottom')],
              ].map(([icon, label, fn]: any) => (
                <IconButton key={icon} icon={icon} size={13} title={`对齐画板 ${label}`} onClick={fn} />
              ))}
              <div style={{ width: 1, height: 18, background: 'var(--line-2)', margin: '0 2px' }} />
              <IconButton icon="front" size={13} title="置顶" onClick={() => reorder('front')} />
              <IconButton icon="back" size={13} title="置底" onClick={() => reorder('back')} />
              <IconButton icon="chevronUp" size={13} title="上移一层" onClick={() => reorder('forward')} />
              <IconButton icon="chevronDown" size={13} title="下移一层" onClick={() => reorder('backward')} />
              <div style={{ width: 1, height: 18, background: 'var(--line-2)', margin: '0 2px' }} />
              <IconButton icon="group" size={13} title="组合" onClick={group} />
              {node.kind === 'group' && (
                <IconButton icon="ungroup" size={13} title="取消组合" onClick={ungroup} />
              )}
            </div>

            <div className="divider" />
            <div className="row between">
              <Toggle
                label="可见"
                checked={node.visible}
                onChange={(v) => patchNode(node.id, { visible: v })}
              />
              <Toggle
                label="锁定"
                checked={node.locked}
                onChange={(v) => patchNode(node.id, { locked: v })}
              />
            </div>
          </Section>

          <Section title="组件属性">
            <KindProps node={node} frame={frame} update={updateProps} />
          </Section>

          {datasets.length > 0 && node.data?.mode === 'dataset' && !frame && (
            <div style={{ padding: '0 12px 12px' }}>
              <div className="hint">
                已绑定数据集但还没有数据,切到「数据」标签刷新一下。
              </div>
            </div>
          )}
        </>
      )}

      {tab === 'style' && (
        <>
          <Section title="填充">
            <PaintField
              value={node.style.fill}
              onChange={(fill) => updateStyle(node.id, { fill })}
            />
          </Section>
          <Section title="描边">
            <PaintField
              value={node.style.stroke}
              onChange={(stroke) => updateStyle(node.id, { stroke })}
            />
            <FieldRow label="线宽">
              <NumberField
                value={node.style.strokeWidth}
                min={0}
                max={40}
                step={0.5}
                onChange={(v) => updateStyle(node.id, { strokeWidth: v })}
              />
            </FieldRow>
            <FieldRow label="虚线">
              <input
                className="input"
                value={(node.style.dash || []).join(',')}
                placeholder="例如 4,4(留空为实线)"
                onChange={(e) =>
                  updateStyle(node.id, {
                    dash: e.target.value
                      .split(',')
                      .map((s) => Number(s.trim()))
                      .filter((n) => Number.isFinite(n) && n > 0),
                  })
                }
              />
            </FieldRow>
          </Section>
          <Section title="圆角">
            {Array.isArray(node.style.radius) ? (
              <div className="field-grid">
                {node.style.radius.map((r, i) => (
                  <div key={i}>
                    <span className="mini-label">{['左上', '右上', '右下', '左下'][i]}</span>
                    <NumberField
                      value={r}
                      min={0}
                      onChange={(v) => {
                        const arr = [...(node.style.radius as number[])] as [number, number, number, number]
                        arr[i] = v
                        updateStyle(node.id, { radius: arr })
                      }}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <FieldRow label="半径">
                <NumberField
                  value={node.style.radius as number}
                  min={0}
                  onChange={(v) => updateStyle(node.id, { radius: v })}
                />
              </FieldRow>
            )}
          </Section>
          <Section title="阴影 / 发光">
            <Toggle
              label="投影"
              checked={!!node.style.shadow}
              onChange={(v) =>
                updateStyle(node.id, {
                  shadow: v ? { color: 'rgba(0,0,0,0.45)', blur: 18, offsetX: 0, offsetY: 6 } : null,
                })
              }
            />
            {node.style.shadow && (
              <div style={{ marginTop: 6 }}>
                <FieldRow label="颜色">
                  <ColorField
                    value={node.style.shadow.color}
                    onChange={(color) => updateStyle(node.id, { shadow: { ...node.style.shadow!, color } })}
                  />
                </FieldRow>
                <div className="field-grid three">
                  <div>
                    <span className="mini-label">模糊</span>
                    <NumberField
                      value={node.style.shadow.blur}
                      min={0}
                      onChange={(blur) => updateStyle(node.id, { shadow: { ...node.style.shadow!, blur } })}
                    />
                  </div>
                  <div>
                    <span className="mini-label">X</span>
                    <NumberField
                      value={node.style.shadow.offsetX}
                      onChange={(offsetX) => updateStyle(node.id, { shadow: { ...node.style.shadow!, offsetX } })}
                    />
                  </div>
                  <div>
                    <span className="mini-label">Y</span>
                    <NumberField
                      value={node.style.shadow.offsetY}
                      onChange={(offsetY) => updateStyle(node.id, { shadow: { ...node.style.shadow!, offsetY } })}
                    />
                  </div>
                </div>
              </div>
            )}
            <div className="divider" />
            <Toggle
              label="外发光"
              checked={!!node.style.glow}
              onChange={(v) => updateStyle(node.id, { glow: v ? { color: 'rgba(51,225,237,0.75)', blur: 16 } : null })}
            />
            {node.style.glow && (
              <div style={{ marginTop: 6 }}>
                <FieldRow label="颜色">
                  <ColorField
                    value={node.style.glow.color}
                    onChange={(color) => updateStyle(node.id, { glow: { ...node.style.glow!, color } })}
                  />
                </FieldRow>
                <FieldRow label="强度">
                  <NumberField
                    value={node.style.glow.blur}
                    min={0}
                    max={80}
                    onChange={(blur) => updateStyle(node.id, { glow: { ...node.style.glow!, blur } })}
                  />
                </FieldRow>
              </div>
            )}
          </Section>
        </>
      )}

      {tab === 'data' && <DataPanel node={node} frame={frame} />}

      {tab === 'anim' && <AnimPanel node={node} />}
    </>
  )
}

/* ------------------------------------------------------------------ *
 * 多选
 * ------------------------------------------------------------------ */

function MultiInspector({ nodes, tab }: { nodes: SceneNode[]; tab: string }) {
  const align = useEditor((s) => s.align)
  const distribute = useEditor((s) => s.distribute)
  const reorder = useEditor((s) => s.reorder)
  const group = useEditor((s) => s.group)
  const ungroup = useEditor((s) => s.ungroup)
  const hasGroup = nodes.some((n) => n.kind === 'group' && (n.children?.length ?? 0) > 0)
  const updateNodes = useEditor((s) => s.updateNodes)
  const ids = nodes.map((n) => n.id)

  const union = nodes.reduce(
    (a, n) => ({
      x: Math.min(a.x, n.x),
      y: Math.min(a.y, n.y),
      x2: Math.max(a.x2, n.x + n.w),
      y2: Math.max(a.y2, n.y + n.h),
    }),
    { x: Infinity, y: Infinity, x2: -Infinity, y2: -Infinity }
  )

  if (tab === 'data' || tab === 'anim') {
    return (
      <div className="inspector-empty">
        <div className="big">
          <Icon name="layers" size={30} />
        </div>
        已选中 {nodes.length} 个元素
        <br />
        「{tab === 'data' ? '数据' : '动效'}」需要单选一个元素
      </div>
    )
  }

  return (
    <>
      <div className="inspector-head">
        <div className="kind-icon">
          <Icon name="layers" size={15} />
        </div>
        <div className="title">
          <div style={{ fontWeight: 600, padding: '2px 5px' }}>{nodes.length} 个元素</div>
          <div className="sub">
            包围盒 {Math.round(union.x2 - union.x)} × {Math.round(union.y2 - union.y)}
          </div>
        </div>
      </div>

      <Section title="组合">
        <button
          className="btn"
          style={{ width: '100%', justifyContent: 'center' }}
          onClick={group}
          disabled={nodes.length < 2}
        >
          <Icon name="group" size={14} /> 组合为组 <span className="kbd">⌘G</span>
        </button>
        {hasGroup && (
          <button
            className="btn"
            style={{ width: '100%', justifyContent: 'center', marginTop: 6 }}
            onClick={ungroup}
          >
            <Icon name="ungroup" size={14} /> 解散组 <span className="kbd">⇧⌘G</span>
          </button>
        )}
        <div className="hint" style={{ marginTop: 8 }}>
          组合后拖动、缩放、旋转都会带着组内元素一起变；双击组内元素可以单独选中它。
        </div>
      </Section>

      <Section title="对齐">
        <div className="row" style={{ flexWrap: 'wrap', gap: 4 }}>
          <IconButton icon="alignLeft" size={14} title="左对齐" onClick={() => align('left')} />
          <IconButton icon="alignCenter" size={14} title="水平居中" onClick={() => align('hcenter')} />
          <IconButton icon="alignRight" size={14} title="右对齐" onClick={() => align('right')} />
          <IconButton icon="alignTop" size={14} title="顶对齐" onClick={() => align('top')} />
          <IconButton icon="alignVCenter" size={14} title="垂直居中" onClick={() => align('vcenter')} />
          <IconButton icon="alignBottom" size={14} title="底对齐" onClick={() => align('bottom')} />
          <div style={{ width: 1, height: 18, background: 'var(--line-2)', margin: '0 2px' }} />
          <IconButton icon="distributeH" size={14} title="水平等距" onClick={() => distribute('h')} />
          <IconButton icon="distributeV" size={14} title="垂直等距" onClick={() => distribute('v')} />
        </div>
      </Section>

      <Section title="排列">
        <div className="row" style={{ flexWrap: 'wrap', gap: 4 }}>
          <IconButton icon="front" size={14} title="置顶" onClick={() => reorder('front')} />
          <IconButton icon="back" size={14} title="置底" onClick={() => reorder('back')} />
          <IconButton icon="chevronUp" size={14} title="上移一层" onClick={() => reorder('forward')} />
          <IconButton icon="chevronDown" size={14} title="下移一层" onClick={() => reorder('backward')} />
          <div style={{ width: 1, height: 18, background: 'var(--line-2)', margin: '0 2px' }} />
          <IconButton icon="group" size={14} title="组合" onClick={group} />
        </div>
        <div className="divider" />
        <div className="row between">
          <Toggle
            label="全部可见"
            checked={nodes.every((n) => n.visible)}
            onChange={(v) => updateNodes(ids, (n) => (n.visible = v))}
          />
          <Toggle
            label="全部锁定"
            checked={nodes.every((n) => n.locked)}
            onChange={(v) => updateNodes(ids, (n) => (n.locked = v))}
          />
        </div>
      </Section>

      <Section title="统一不透明度">
        <SliderField
          value={Math.round((nodes[0].opacity ?? 1) * 100)}
          min={0}
          max={100}
          step={1}
          onChange={(v) => updateNodes(ids, (n) => (n.opacity = v / 100))}
          format={(v) => `${v}%`}
        />
      </Section>
    </>
  )
}

/* ------------------------------------------------------------------ *
 * 数据绑定
 * ------------------------------------------------------------------ */

function DataPanel({ node, frame }: { node: SceneNode; frame: DataFrame | null }) {
  const datasets = useEditor((s) => s.datasets)
  const errors = useDataStore((s) => s.errors)
  const loading = useDataStore((s) => s.loading)
  const fetchFrame = useDataStore((s) => s.fetchFrame)
  const updateNodes = useEditor((s) => s.updateNodes)

  const binding = node.data ?? { mode: 'static', refreshMs: 0 }
  const dataset = datasets.find((d) => d.id === binding.datasetId)
  const numeric = frame?.columns.filter((c) => c.type === 'number') || []
  const allCols = frame?.columns || []
  const supportsFieldMap = [
    'kpi',
    'barChart',
    'lineChart',
    'pieChart',
    'radarChart',
    'gauge',
    'table',
    'progress',
    'ticker',
  ].includes(node.kind)

  const setProps = (patch: Record<string, any>) =>
    updateNodes([node.id], (n) => {
      n.props = { ...n.props, ...patch }
    })

  return (
    <>
      <Section title="数据来源">
        <div className="seg" style={{ marginBottom: 8 }}>
          <button
            className={binding.mode === 'static' ? 'active' : ''}
            onClick={() => updateNodes([node.id], (n) => (n.data = { ...binding, mode: 'static' }))}
          >
            静态数据
          </button>
          <button
            className={binding.mode === 'dataset' ? 'active' : ''}
            onClick={() => updateNodes([node.id], (n) => (n.data = { ...binding, mode: 'dataset' }))}
          >
            数据集
          </button>
        </div>

        {binding.mode === 'dataset' ? (
          <>
            <FieldRow label="数据集">
              <select
                className="select"
                value={binding.datasetId ?? ''}
                onChange={(e) =>
                  updateNodes([node.id], (n) => {
                    n.data = { ...binding, mode: 'dataset', datasetId: e.target.value }
                  })
                }
              >
                <option value="">选择数据集…</option>
                {datasets.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                    {d.type === 'sim' ? ' (模拟)' : ''}
                  </option>
                ))}
              </select>
            </FieldRow>
            {dataset && <div className="hint" style={{ marginBottom: 6 }}>{dataset.description}</div>}
            <FieldRow label="刷新间隔">
              <div className="row">
                <NumberField
                  value={binding.refreshMs ?? 0}
                  min={0}
                  step={1000}
                  suffix="ms"
                  onChange={(v) => updateNodes([node.id], (n) => (n.data = { ...binding, refreshMs: v }))}
                />
                <button
                  className="btn sm"
                  onClick={() => binding.datasetId && fetchFrame(binding.datasetId)}
                  title="立即刷新"
                >
                  <Icon name={loading[binding.datasetId ?? ''] ? 'refresh' : 'refresh'} size={12} />
                </button>
              </div>
            </FieldRow>
            <div className="hint" style={{ marginBottom: 8 }}>
              0 = 不自动刷新;大于 0 时按间隔轮询,适合实时大屏。
            </div>
            {binding.datasetId && errors[binding.datasetId] && (
              <div className="error-text" style={{ marginBottom: 8 }}>
                {errors[binding.datasetId]}
              </div>
            )}
          </>
        ) : (
          <div className="field-row wide">
            <label>静态数据(JSON 对象数组)</label>
            <textarea
              className="textarea"
              rows={5}
              spellCheck={false}
              defaultValue={JSON.stringify(node.props?.staticRows ?? [{ name: 'A', value: 40 }], null, 1)}
              onBlur={(e) => {
                try {
                  const parsed = JSON.parse(e.target.value)
                  if (Array.isArray(parsed)) setProps({ staticRows: parsed })
                } catch {
                  /* 非法 JSON 忽略 */
                }
              }}
            />
            <div className="hint">失焦即应用,每项对象的 key 会成为字段名。</div>
          </div>
        )}
      </Section>

      {supportsFieldMap && frame && (
        <>
          <Section
            title="字段映射"
            actions={
              <button
                className="btn sm ghost"
                onClick={() => autoMapFields(node, frame, setProps)}
                title="按字段类型自动填好"
              >
                自动映射
              </button>
            }
          >
            {(node.kind === 'barChart' || node.kind === 'lineChart' || node.kind === 'radarChart') && (
              <FieldRow label="分类字段">
                <SelectField
                  value={node.props.categoryField || node.props.xField || ''}
                  placeholder="(自动)"
                  options={allCols.map((c) => ({ value: c.key, label: `${c.label} · ${c.type === 'number' ? '数值' : '文本'}` }))}
                  onChange={(v) =>
                    setProps(node.kind === 'lineChart' ? { xField: v } : { categoryField: v })
                  }
                />
              </FieldRow>
            )}

            {(node.kind === 'barChart' || node.kind === 'lineChart' || node.kind === 'radarChart') && (
              <div className="field-row wide">
                <label>数值系列(可多选)</label>
                <div className="field-list">
                  {numeric.map((c) => {
                    const selected: string[] = node.props.valueFields || []
                    const checked = selected.includes(c.key)
                    return (
                      <label key={c.key} className="check-row">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            const next = checked ? selected.filter((k) => k !== c.key) : [...selected, c.key]
                            setProps({ valueFields: next })
                          }}
                        />
                        {c.label}
                        <span className="type">数值</span>
                      </label>
                    )
                  })}
                </div>
              </div>
            )}

            {(node.kind === 'pieChart' || node.kind === 'gauge' || node.kind === 'progress' || node.kind === 'kpi') && (
              <FieldRow label={node.kind === 'pieChart' ? '数值字段' : '指标字段'}>
                <SelectField
                  value={node.kind === 'pieChart' ? node.props.valueField || '' : node.props.valueField || ''}
                  placeholder="(自动)"
                  options={numeric.map((c) => ({ value: c.key, label: c.label }))}
                  onChange={(v) => setProps({ valueField: v })}
                />
              </FieldRow>
            )}

            {(node.kind === 'gauge' || node.kind === 'kpi') && (
              <FieldRow label="聚合方式">
                <Segmented
                  value={node.props.aggregate || 'avg'}
                  onChange={(v) => setProps({ aggregate: v })}
                  options={[
                    { value: 'avg', label: '平均' },
                    { value: 'sum', label: '求和' },
                    { value: 'max', label: '最大' },
                    { value: 'first', label: '首行' },
                    { value: 'count', label: '行数' },
                  ]}
                />
              </FieldRow>
            )}

            {(node.kind === 'pieChart' || node.kind === 'barChart') && (
              <FieldRow label="分类字段">
                <SelectField
                  value={node.props.categoryField || ''}
                  placeholder="(自动)"
                  options={allCols.map((c) => ({ value: c.key, label: c.label }))}
                  onChange={(v) => setProps({ categoryField: v })}
                />
              </FieldRow>
            )}

            {node.kind === 'progress' && (
              <>
                <FieldRow label="名称字段">
                  <SelectField
                    value={node.props.labelField || ''}
                    placeholder="(自动)"
                    options={allCols.map((c) => ({ value: c.key, label: c.label }))}
                    onChange={(v) => setProps({ labelField: v })}
                  />
                </FieldRow>
                <FieldRow label="最大值字段">
                  <SelectField
                    value={node.props.maxField || ''}
                    placeholder="(固定 100)"
                    options={numeric.map((c) => ({ value: c.key, label: c.label }))}
                    onChange={(v) => setProps({ maxField: v })}
                  />
                </FieldRow>
              </>
            )}

            {(node.kind === 'table' || node.kind === 'ticker') && (
              <button
                className="btn sm"
                style={{ width: '100%' }}
                onClick={() =>
                  setProps({
                    columns: frame.columns.map((c) => ({
                      key: c.key,
                      label: c.label,
                      width: 0,
                      align: c.type === 'number' ? 'right' : 'left',
                      format: c.type === 'number' ? 'number' : 'text',
                    })),
                  })
                }
              >
                <Icon name="table" size={12} /> 用全部字段生成列
              </button>
            )}
          </Section>

          <Section title={`数据预览 · ${frame.rows.length} 行`}>
            <div className="data-preview">
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      {frame.columns.slice(0, 6).map((c) => (
                        <th key={c.key}>{c.label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {frame.rows.slice(0, 6).map((row, i) => (
                      <tr key={i}>
                        {frame.columns.slice(0, 6).map((c) => (
                          <td key={c.key}>{String(row[c.key] ?? '')}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="hint" style={{ marginTop: 6, fontSize: 10 }}>
              来源:{frame.source ?? '-'} · {new Date(frame.fetchedAt || Date.now()).toLocaleTimeString()}
            </div>
          </Section>
        </>
      )}

      {supportsFieldMap && !frame && (
        <div style={{ padding: '0 12px 12px' }}>
          <div className="hint">
            {binding.mode === 'dataset'
              ? '选择数据集后即可看到字段映射与预览。'
              : '静态数据为空时组件会显示为空状态。'}
          </div>
        </div>
      )}
    </>
  )
}

function autoMapFields(node: SceneNode, frame: DataFrame, setProps: (p: Record<string, any>) => void) {
  const numeric = frame.columns.filter((c) => c.type === 'number').map((c) => c.key)
  const text = frame.columns.filter((c) => c.type === 'string').map((c) => c.key)
  const patch: Record<string, any> = {}
  if (text[0]) {
    patch.categoryField = text[0]
    patch.xField = text[0]
    patch.labelField = text[0]
  }
  if (numeric.length) {
    if (node.kind === 'lineChart' || node.kind === 'radarChart') patch.valueFields = numeric.slice(0, 2)
    else if (node.kind === 'barChart') patch.valueFields = numeric.slice(0, 1)
    patch.valueField = numeric[0]
  }
  setProps(patch)
}

/* ------------------------------------------------------------------ *
 * 动效
 * ------------------------------------------------------------------ */

function AnimPanel({ node }: { node: SceneNode }) {
  const updateNodes = useEditor((s) => s.updateNodes)
  const anim = node.animation ?? { enter: 'fade', loop: 'none', duration: 800, delay: 0 }
  const set = (patch: Partial<typeof anim>) =>
    updateNodes([node.id], (n) => {
      n.animation = { ...anim, ...patch }
    })

  return (
    <>
      <Section title="入场动画">
        <FieldRow label="类型">
          <select className="select" value={anim.enter} onChange={(e) => set({ enter: e.target.value as any })}>
            <option value="none">无</option>
            <option value="fade">淡入</option>
            <option value="rise">上浮</option>
            <option value="scale">缩放</option>
            <option value="clip">展开</option>
          </select>
        </FieldRow>
        <FieldRow label="时长">
          <NumberField value={anim.duration} min={0} max={5000} step={100} suffix="ms" onChange={(v) => set({ duration: v })} />
        </FieldRow>
        <FieldRow label="延迟">
          <NumberField value={anim.delay} min={0} max={8000} step={50} suffix="ms" onChange={(v) => set({ delay: v })} />
        </FieldRow>
      </Section>
      <Section title="循环动画">
        <FieldRow label="类型">
          <select className="select" value={anim.loop || 'none'} onChange={(e) => set({ loop: e.target.value as any })}>
            <option value="none">无</option>
            <option value="pulse">呼吸</option>
            <option value="float">浮动</option>
            <option value="blink">闪烁</option>
          </select>
        </FieldRow>
        <div className="hint">
          入场动画在打开大屏时按延迟依次播放;循环动画常驻。数据组件的曲线动画由组件自身驱动。
        </div>
      </Section>
    </>
  )
}

/* ------------------------------------------------------------------ *
 * 组件专属属性
 * ------------------------------------------------------------------ */

function KindProps({
  node,
  frame,
  update,
}: {
  node: SceneNode
  frame: DataFrame | null
  update: (id: string, patch: Record<string, any>) => void
}) {
  const p = node.props || {}
  const set = (patch: Record<string, any>) => update(node.id, patch)
  const allCols = frame?.columns || []
  const numeric = allCols.filter((c) => c.type === 'number')

  switch (node.kind) {
    case 'text':
      return (
        <>
          <FieldRow label="内容">
            <TextField value={p.text ?? ''} onChange={(v) => set({ text: v })} multiline rows={3} />
          </FieldRow>
          <div className="field-grid">
            <div>
              <span className="mini-label">字号</span>
              <NumberField value={p.fontSize ?? 22} min={8} max={200} onChange={(v) => set({ fontSize: v })} />
            </div>
            <div>
              <span className="mini-label">字重</span>
              <select className="select" value={p.fontWeight ?? 500} onChange={(e) => set({ fontWeight: Number(e.target.value) })}>
                {[300, 400, 500, 600, 700, 800].map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <FieldRow label="颜色">
            <ColorField value={p.color ?? '#E8F6FF'} onChange={(v) => set({ color: v })} />
          </FieldRow>
          <div className="field-grid">
            <div>
              <span className="mini-label">水平</span>
              <Segmented
                value={p.align ?? 'left'}
                onChange={(v) => set({ align: v })}
                options={[
                  { value: 'left', label: '左' },
                  { value: 'center', label: '中' },
                  { value: 'right', label: '右' },
                ]}
              />
            </div>
            <div>
              <span className="mini-label">垂直</span>
              <Segmented
                value={p.valign ?? 'middle'}
                onChange={(v) => set({ valign: v })}
                options={[
                  { value: 'top', label: '上' },
                  { value: 'middle', label: '中' },
                  { value: 'bottom', label: '下' },
                ]}
              />
            </div>
          </div>
          <FieldRow label="字间距">
            <NumberField value={p.letterSpacing ?? 0} step={0.5} onChange={(v) => set({ letterSpacing: v })} />
          </FieldRow>
        </>
      )

    case 'line':
      return (
        <>
          <div className="field-grid">
            {(['x1', 'y1', 'x2', 'y2'] as const).map((k) => (
              <div key={k}>
                <span className="mini-label">{k.toUpperCase()} (0~1)</span>
                <NumberField
                  value={p[k] ?? (k.startsWith('x') ? (k === 'x1' ? 0 : 1) : 0.5)}
                  min={-2}
                  max={3}
                  step={0.05}
                  onChange={(v) => set({ [k]: v })}
                />
              </div>
            ))}
          </div>
          <div className="row between" style={{ marginTop: 6 }}>
            <Toggle label="终点箭头" checked={!!p.arrowEnd} onChange={(v) => set({ arrowEnd: v })} />
            <Toggle label="起点箭头" checked={!!p.arrowStart} onChange={(v) => set({ arrowStart: v })} />
          </div>
          <FieldRow label="箭头大小">
            <NumberField value={p.arrowSize ?? 10} min={2} max={40} onChange={(v) => set({ arrowSize: v })} />
          </FieldRow>
        </>
      )

    case 'image':
      return (
        <>
          <FieldRow label="图片地址">
            <div className="row">
              <input
                className="input"
                value={p.src ?? ''}
                placeholder="https:// 或 /api/assets/…"
                onChange={(e) => set({ src: e.target.value })}
              />
            </div>
          </FieldRow>
          <label className="btn sm" style={{ width: '100%', cursor: 'pointer' }}>
            <Icon name="image" size={12} /> 上传本地图片
            <input
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (!file) return
                const reader = new FileReader()
                reader.onload = async () => {
                  try {
                    const res = await fetch('/api/assets', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ name: file.name, mime: file.type, data: reader.result }),
                    })
                    const json = await res.json()
                    if (json.url) set({ src: json.url })
                  } catch {
                    /* ignore */
                  }
                }
                reader.readAsDataURL(file)
              }}
            />
          </label>
          <FieldRow label="填充方式">
            <Segmented
              value={p.fit ?? 'cover'}
              onChange={(v) => set({ fit: v })}
              options={[
                { value: 'cover', label: '裁切' },
                { value: 'contain', label: '完整' },
                { value: 'fill', label: '拉伸' },
              ]}
            />
          </FieldRow>
        </>
      )

    case 'kpi':
      return (
        <>
          <FieldRow label="标签">
            <TextField value={p.label ?? ''} onChange={(v) => set({ label: v })} />
          </FieldRow>
          <div className="field-grid">
            <div>
              <span className="mini-label">数值</span>
              <NumberField value={p.value ?? 0} onChange={(v) => set({ value: v })} />
            </div>
            <div>
              <span className="mini-label">小数位</span>
              <NumberField value={p.decimals ?? 0} min={0} max={4} onChange={(v) => set({ decimals: v })} />
            </div>
          </div>
          <div className="field-grid">
            <div>
              <span className="mini-label">单位</span>
              <TextField value={p.unit ?? ''} onChange={(v) => set({ unit: v })} />
            </div>
            <div>
              <span className="mini-label">趋势 %</span>
              <NumberField value={p.trend ?? 0} step={0.1} onChange={(v) => set({ trend: v })} />
            </div>
          </div>
          <FieldRow label="趋势说明">
            <TextField value={p.trendLabel ?? ''} onChange={(v) => set({ trendLabel: v })} />
          </FieldRow>
          <FieldRow label="主题色">
            <ColorField value={p.accent ?? '#33E1ED'} onChange={(v) => set({ accent: v })} />
          </FieldRow>
          <Toggle label="上升为好" checked={p.compareUpIsGood !== false} onChange={(v) => set({ compareUpIsGood: v })} />
        </>
      )

    case 'barChart':
      return (
        <>
          <FieldRow label="方向">
            <Segmented
              value={p.direction ?? 'vertical'}
              onChange={(v) => set({ direction: v })}
              options={[
                { value: 'vertical', label: '纵向' },
                { value: 'horizontal', label: '横向' },
              ]}
            />
          </FieldRow>
          <FieldRow label="分类字段">
            <SelectField
              value={p.categoryField || ''}
              placeholder="(自动)"
              options={allCols.map((c) => ({ value: c.key, label: c.label }))}
              onChange={(v) => set({ categoryField: v })}
            />
          </FieldRow>
          <FieldRow label="柱宽比例">
            <SliderField value={p.barWidthRatio ?? 0.5} min={0.1} max={1} step={0.05} onChange={(v) => set({ barWidthRatio: v })} />
          </FieldRow>
          <FieldRow label="单位">
            <TextField value={p.unit ?? ''} onChange={(v) => set({ unit: v })} />
          </FieldRow>
          <Toggle label="显示数值" checked={p.showValues !== false} onChange={(v) => set({ showValues: v })} />
          <Toggle label="显示网格" checked={p.showGrid !== false} onChange={(v) => set({ showGrid: v })} />
          <Toggle label="渐变柱体" checked={p.gradient !== false} onChange={(v) => set({ gradient: v })} />
          <ColorList colors={p.colors || []} onChange={(colors) => set({ colors })} />
        </>
      )

    case 'lineChart':
      return (
        <>
          <FieldRow label="X 字段">
            <SelectField
              value={p.xField || ''}
              placeholder="(自动)"
              options={allCols.map((c) => ({ value: c.key, label: c.label }))}
              onChange={(v) => set({ xField: v })}
            />
          </FieldRow>
          <Toggle label="平滑曲线" checked={p.smooth !== false} onChange={(v) => set({ smooth: v })} />
          <Toggle label="面积填充" checked={p.area !== false} onChange={(v) => set({ area: v })} />
          <Toggle label="数据点" checked={p.showDots !== false} onChange={(v) => set({ showDots: v })} />
          <Toggle label="图例" checked={p.showLegend !== false} onChange={(v) => set({ showLegend: v })} />
          <Toggle label="网格" checked={p.showGrid !== false} onChange={(v) => set({ showGrid: v })} />
          <FieldRow label="单位">
            <TextField value={p.unit ?? ''} onChange={(v) => set({ unit: v })} />
          </FieldRow>
          <div className="divider" />
          <span className="mini-label">系列名称(逗号分隔,与数值字段顺序对应)</span>
          <input
            className="input"
            defaultValue={(p.seriesNames || []).join(',')}
            onBlur={(e) => set({ seriesNames: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })}
            placeholder="进站,出站"
            style={{ marginBottom: 8 }}
          />
          <ColorList colors={p.colors || []} onChange={(colors) => set({ colors })} />
        </>
      )

    case 'pieChart':
      return (
        <>
          <FieldRow label="分类字段">
            <SelectField
              value={p.categoryField || ''}
              placeholder="(自动)"
              options={allCols.map((c) => ({ value: c.key, label: c.label }))}
              onChange={(v) => set({ categoryField: v })}
            />
          </FieldRow>
          <FieldRow label="内半径">
            <SliderField value={p.innerRadius ?? 0.6} min={0} max={0.9} step={0.02} onChange={(v) => set({ innerRadius: v })} format={(v) => `${Math.round(v * 100)}%`} />
          </FieldRow>
          <Toggle label="显示图例" checked={p.showLegend !== false} onChange={(v) => set({ showLegend: v })} />
          <FieldRow label="中心文字">
            <TextField value={p.centerLabel ?? ''} onChange={(v) => set({ centerLabel: v })} placeholder="总计" />
          </FieldRow>
          <FieldRow label="单位">
            <TextField value={p.unit ?? ''} onChange={(v) => set({ unit: v })} />
          </FieldRow>
          <ColorList colors={p.colors || []} onChange={(colors) => set({ colors })} />
        </>
      )

    case 'radarChart':
      return (
        <>
          <FieldRow label="轴标签字段">
            <SelectField
              value={p.categoryField || ''}
              placeholder="(自动)"
              options={allCols.map((c) => ({ value: c.key, label: c.label }))}
              onChange={(v) => set({ categoryField: v })}
            />
          </FieldRow>
          <FieldRow label="最大值">
            <NumberField value={p.max ?? 100} min={1} onChange={(v) => set({ max: v })} />
          </FieldRow>
          <Toggle label="显示图例" checked={p.showLegend !== false} onChange={(v) => set({ showLegend: v })} />
          <ColorList colors={p.colors || []} onChange={(colors) => set({ colors })} />
        </>
      )

    case 'gauge':
      return (
        <>
          <div className="field-grid">
            <div>
              <span className="mini-label">当前值</span>
              <NumberField value={p.value ?? 0} onChange={(v) => set({ value: v })} />
            </div>
            <div>
              <span className="mini-label">小数位</span>
              <NumberField value={p.decimals ?? 1} min={0} max={3} onChange={(v) => set({ decimals: v })} />
            </div>
            <div>
              <span className="mini-label">最小</span>
              <NumberField value={p.min ?? 0} onChange={(v) => set({ min: v })} />
            </div>
            <div>
              <span className="mini-label">最大</span>
              <NumberField value={p.max ?? 100} onChange={(v) => set({ max: v })} />
            </div>
          </div>
          <FieldRow label="单位">
            <TextField value={p.unit ?? ''} onChange={(v) => set({ unit: v })} />
          </FieldRow>
          <FieldRow label="说明">
            <TextField value={p.label ?? ''} onChange={(v) => set({ label: v })} />
          </FieldRow>
          <FieldRow label="刻度段数">
            <NumberField value={p.splitNumber ?? 5} min={2} max={12} onChange={(v) => set({ splitNumber: v })} />
          </FieldRow>
          <div className="hint">绑定数据集时,按「聚合方式」取值(平均/求和/最大/首行)。</div>
        </>
      )

    case 'table':
      return (
        <>
          <ColumnsEditor
            columns={p.columns || []}
            columnsAvailable={allCols}
            onChange={(columns) => set({ columns })}
            withFormat
          />
          <FieldRow label="行高">
            <NumberField value={p.rowHeight ?? 32} min={14} max={80} onChange={(v) => set({ rowHeight: v })} />
          </FieldRow>
          <FieldRow label="字号">
            <NumberField value={p.fontSize ?? 11} min={8} max={24} onChange={(v) => set({ fontSize: v })} />
          </FieldRow>
          <Toggle label="表头" checked={p.header !== false} onChange={(v) => set({ header: v })} />
          <Toggle label="斑马纹" checked={p.zebra !== false} onChange={(v) => set({ zebra: v })} />
          <Toggle label="高亮首行" checked={!!p.highlightFirst} onChange={(v) => set({ highlightFirst: v })} />
          <Toggle label="排名徽标" checked={!!p.rankBadge} onChange={(v) => set({ rankBadge: v })} />
        </>
      )

    case 'progress':
      return (
        <>
          <FieldRow label="名称字段">
            <SelectField
              value={p.labelField || ''}
              placeholder="(自动)"
              options={allCols.map((c) => ({ value: c.key, label: c.label }))}
              onChange={(v) => set({ labelField: v })}
            />
          </FieldRow>
          <FieldRow label="数值字段">
            <SelectField
              value={p.valueField || ''}
              placeholder="(自动)"
              options={numeric.map((c) => ({ value: c.key, label: c.label }))}
              onChange={(v) => set({ valueField: v })}
            />
          </FieldRow>
          <FieldRow label="最大值字段">
            <SelectField
              value={p.maxField || ''}
              placeholder="(固定值)"
              options={numeric.map((c) => ({ value: c.key, label: c.label }))}
              onChange={(v) => set({ maxField: v })}
            />
          </FieldRow>
          {!p.maxField && (
            <FieldRow label="最大值">
              <NumberField value={p.max ?? 100} min={1} onChange={(v) => set({ max: v })} />
            </FieldRow>
          )}
          <div className="field-grid">
            <div>
              <span className="mini-label">条高</span>
              <NumberField value={p.barHeight ?? 8} min={2} max={30} onChange={(v) => set({ barHeight: v })} />
            </div>
            <div>
              <span className="mini-label">行距</span>
              <NumberField value={p.gap ?? 34} min={16} max={120} onChange={(v) => set({ gap: v })} />
            </div>
          </div>
          <Toggle label="显示百分比" checked={p.showPercent !== false} onChange={(v) => set({ showPercent: v })} />
          <Toggle label="显示数值/总量" checked={!!p.showCount} onChange={(v) => set({ showCount: v })} />
          <ColorList colors={p.colors || []} onChange={(colors) => set({ colors })} />
        </>
      )

    case 'ticker':
      return (
        <>
          <ColumnsEditor
            columns={p.columns || []}
            columnsAvailable={allCols}
            onChange={(columns) => set({ columns })}
            withFormat
          />
          <FieldRow label="行高">
            <NumberField value={p.rowHeight ?? 34} min={16} max={80} onChange={(v) => set({ rowHeight: v })} />
          </FieldRow>
          <FieldRow label="滚动速度">
            <NumberField value={p.speed ?? 24} min={0} max={200} suffix="px/s" onChange={(v) => set({ speed: v })} />
          </FieldRow>
          <Toggle label="表头" checked={!!p.header} onChange={(v) => set({ header: v })} />
          <Toggle label="斑马纹" checked={p.zebra !== false} onChange={(v) => set({ zebra: v })} />
          <div className="hint">速度设为 0 则静止;列 1 会自动按级别上色(严重/警告/提示)。</div>
        </>
      )

    case 'clock':
      return (
        <>
          <FieldRow label="字号">
            <NumberField value={p.fontSize ?? 26} min={10} max={90} onChange={(v) => set({ fontSize: v })} />
          </FieldRow>
          <FieldRow label="对齐">
            <Segmented
              value={p.align ?? 'left'}
              onChange={(v) => set({ align: v })}
              options={[
                { value: 'left', label: '左' },
                { value: 'center', label: '中' },
                { value: 'right', label: '右' },
              ]}
            />
          </FieldRow>
          <Toggle label="显示日期" checked={p.showDate !== false} onChange={(v) => set({ showDate: v })} />
          <Toggle label="显示星期" checked={p.showWeek !== false} onChange={(v) => set({ showWeek: v })} />
          <Toggle label="冒号闪烁" checked={p.blink !== false} onChange={(v) => set({ blink: v })} />
          <FieldRow label="主题色">
            <ColorField value={p.accent ?? '#33E1ED'} onChange={(v) => set({ accent: v })} />
          </FieldRow>
        </>
      )

    case 'deco':
      return (
        <>
          <FieldRow label="装饰样式">
            <SelectField
              value={p.variant ?? 'panel'}
              onChange={(v) => set({ variant: v })}
              options={[
                { value: 'panel', label: '面板边框 + 标题' },
                { value: 'title', label: '大屏主标题' },
                { value: 'corners', label: '四角定位' },
                { value: 'scanline', label: '扫描线' },
                { value: 'dotgrid', label: '点阵网格' },
                { value: 'ring', label: '旋转光环' },
              ]}
            />
          </FieldRow>
          {p.variant === 'title' ? (
            <>
              <FieldRow label="主标题">
                <TextField value={p.text ?? ''} onChange={(v) => set({ text: v })} />
              </FieldRow>
              <FieldRow label="副标题">
                <TextField value={p.subtitle ?? ''} onChange={(v) => set({ subtitle: v })} />
              </FieldRow>
              <FieldRow label="字号">
                <NumberField value={p.fontSize ?? 40} min={12} max={120} onChange={(v) => set({ fontSize: v })} />
              </FieldRow>
            </>
          ) : p.variant === 'corners' ? (
            <>
              <FieldRow label="尺寸">
                <NumberField value={p.size ?? 26} min={4} max={120} onChange={(v) => set({ size: v })} />
              </FieldRow>
              <FieldRow label="线宽">
                <NumberField value={p.strokeWidth ?? 2} min={1} max={10} onChange={(v) => set({ strokeWidth: v })} />
              </FieldRow>
            </>
          ) : p.variant === 'scanline' ? (
            <>
              <FieldRow label="间距">
                <NumberField value={p.gap ?? 6} min={2} max={40} onChange={(v) => set({ gap: v })} />
              </FieldRow>
              <FieldRow label="速度">
                <NumberField value={p.speed ?? 46} min={0} max={300} onChange={(v) => set({ speed: v })} />
              </FieldRow>
            </>
          ) : p.variant === 'dotgrid' ? (
            <>
              <FieldRow label="间距">
                <NumberField value={p.gap ?? 24} min={6} max={80} onChange={(v) => set({ gap: v })} />
              </FieldRow>
              <FieldRow label="点大小">
                <NumberField value={p.dotRadius ?? 1} min={0.4} max={6} step={0.2} onChange={(v) => set({ dotRadius: v })} />
              </FieldRow>
            </>
          ) : p.variant === 'ring' ? (
            <FieldRow label="环数量">
              <NumberField value={p.count ?? 3} min={1} max={8} onChange={(v) => set({ count: v })} />
            </FieldRow>
          ) : (
            <>
              <FieldRow label="标题">
                <TextField value={p.title ?? ''} onChange={(v) => set({ title: v })} />
              </FieldRow>
              <FieldRow label="副标题">
                <TextField value={p.subtitle ?? ''} onChange={(v) => set({ subtitle: v })} />
              </FieldRow>
              <FieldRow label="标题字号">
                <NumberField value={p.titleSize ?? 15} min={10} max={40} onChange={(v) => set({ titleSize: v })} />
              </FieldRow>
              <Toggle label="显示标题" checked={p.showTitle !== false} onChange={(v) => set({ showTitle: v })} />
            </>
          )}
          <FieldRow label="主题色">
            <ColorField value={p.accent ?? '#33E1ED'} onChange={(v) => set({ accent: v })} />
          </FieldRow>
        </>
      )

    case 'group':
      return (
        <div className="hint">
          分组包含 {node.children?.length ?? 0} 个元素。双击画布上的分组可进入编辑(Alt + 点击选中内部元素)。
        </div>
      )

    default:
      return <div className="hint">这个组件没有可调属性。</div>
  }
}

/* ------------------------------------------------------------------ *
 * 子组件
 * ------------------------------------------------------------------ */

function PaintField({ value, onChange }: { value: Paint; onChange: (p: Paint) => void }) {
  const type = value?.type ?? 'none'
  const stops = (value as any)?.stops || [
    { offset: 0, color: '#33E1ED' },
    { offset: 1, color: 'rgba(51,225,237,0.1)' },
  ]

  const switchType = (t: string) => {
    if (t === 'none') onChange({ type: 'none' })
    else if (t === 'solid') onChange({ type: 'solid', color: (stops[0]?.color || '#33E1ED').slice(0, 7) })
    else if (t === 'linear')
      onChange({
        type: 'linear',
        angle: 135,
        stops: [
          { offset: 0, color: stops[0]?.color || '#33E1ED' },
          { offset: 1, color: stops[1]?.color || 'rgba(51,225,237,0.1)' },
        ],
      })
    else
      onChange({
        type: 'radial',
        stops: [
          { offset: 0, color: stops[0]?.color || '#33E1ED' },
          { offset: 1, color: stops[1]?.color || 'rgba(51,225,237,0)' },
        ],
      })
  }

  return (
    <>
      <div className="seg" style={{ marginBottom: 8 }}>
        {[
          ['none', '无'],
          ['solid', '纯色'],
          ['linear', '渐变'],
          ['radial', '径向'],
        ].map(([t, label]) => (
          <button key={t} className={type === t ? 'active' : ''} onClick={() => switchType(t)}>
            {label}
          </button>
        ))}
      </div>

      {type === 'solid' && (
        <ColorField value={(value as any).color} onChange={(color) => onChange({ type: 'solid', color })} />
      )}

      {type === 'linear' && (
        <>
          <FieldRow label="角度">
            <NumberField
              value={(value as any).angle ?? 135}
              min={-360}
              max={360}
              onChange={(angle) => onChange({ ...(value as any), angle })}
            />
          </FieldRow>
          <div className="stop-list">
            {[0, stops.length - 1].map((idx, i) => (
              <div key={idx} className="stop-item">
                <span className="mini-label" style={{ width: 34, margin: 0 }}>
                  {i === 0 ? '起始' : '结束'}
                </span>
                <ColorField
                  value={stops[idx]?.color}
                  onChange={(color) => {
                    const next = stops.map((s: any, si: number) => (si === idx ? { ...s, color } : s))
                    onChange({ ...(value as any), stops: next })
                  }}
                />
              </div>
            ))}
          </div>
        </>
      )}

      {type === 'radial' && (
        <div className="stop-list">
          {[0, stops.length - 1].map((idx, i) => (
            <div key={idx} className="stop-item">
              <span className="mini-label" style={{ width: 34, margin: 0 }}>
                {i === 0 ? '中心' : '边缘'}
              </span>
              <ColorField
                value={stops[idx]?.color}
                onChange={(color) => {
                  const next = stops.map((s: any, si: number) => (si === idx ? { ...s, color } : s))
                  onChange({ ...(value as any), stops: next })
                }}
              />
            </div>
          ))}
        </div>
      )}
    </>
  )
}

function ColorList({ colors, onChange }: { colors: string[]; onChange: (c: string[]) => void }) {
  const list = colors.length ? colors : ['#33E1ED']
  return (
    <div style={{ marginTop: 6 }}>
      <span className="mini-label">配色</span>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {list.map((c, i) => (
          <div key={i} style={{ width: 28 }}>
            <input
              type="color"
              value={/^#[0-9a-f]{6}$/i.test(c) ? c : '#33E1ED'}
              onChange={(e) => {
                const next = [...list]
                next[i] = e.target.value
                onChange(next)
              }}
              style={{ width: 28 }}
            />
          </div>
        ))}
        <button className="btn sm icon" title="增加配色" onClick={() => onChange([...list, '#3D8BFF'])}>
          <Icon name="plus" size={11} />
        </button>
        {list.length > 1 && (
          <button className="btn sm icon" title="减少配色" onClick={() => onChange(list.slice(0, -1))}>
            <Icon name="minus" size={11} />
          </button>
        )}
      </div>
    </div>
  )
}

function ColumnsEditor({
  columns,
  columnsAvailable,
  onChange,
  withFormat,
}: {
  columns: any[]
  columnsAvailable: { key: string; label: string; type: string }[]
  onChange: (cols: any[]) => void
  withFormat?: boolean
}) {
  return (
    <div style={{ marginBottom: 8 }}>
      <div className="section-title" style={{ marginBottom: 6 }}>
        <span>列配置</span>
        <div className="actions">
          <button
            className="btn sm ghost"
            onClick={() =>
              onChange(
                columnsAvailable.map((c) => ({
                  key: c.key,
                  label: c.label,
                  width: 0,
                  align: c.type === 'number' ? 'right' : 'left',
                  format: c.type === 'number' ? 'number' : 'text',
                }))
              )
            }
          >
            全部
          </button>
          <button
            className="btn sm ghost"
            onClick={() => onChange([...columns, { key: columnsAvailable[0]?.key ?? '', label: '新列', width: 0 }])}
          >
            <Icon name="plus" size={11} />
          </button>
        </div>
      </div>
      {columns.length === 0 && <div className="hint">未配置时按数据字段自动生成。</div>}
      {columns.map((col, i) => (
        <div key={i} style={{ display: 'flex', gap: 4, marginBottom: 4, alignItems: 'center' }}>
          <select
            className="select"
            style={{ flex: 1, minWidth: 0 }}
            value={col.key}
            onChange={(e) => {
              const next = [...columns]
              next[i] = { ...col, key: e.target.value }
              onChange(next)
            }}
          >
            {columnsAvailable.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
            {!columnsAvailable.some((c) => c.key === col.key) && <option value={col.key}>{col.key || '(空)'}</option>}
          </select>
          <input
            className="input"
            style={{ width: 56 }}
            value={col.label ?? ''}
            placeholder="标题"
            onChange={(e) => {
              const next = [...columns]
              next[i] = { ...col, label: e.target.value }
              onChange(next)
            }}
          />
          <input
            className="input"
            style={{ width: 42 }}
            type="number"
            title="固定宽度,0 为自适应"
            value={col.width ?? 0}
            onChange={(e) => {
              const next = [...columns]
              next[i] = { ...col, width: Number(e.target.value) || 0 }
              onChange(next)
            }}
          />
          {withFormat && (
            <select
              className="select"
              style={{ width: 58 }}
              value={col.format ?? 'text'}
              onChange={(e) => {
                const next = [...columns]
                next[i] = { ...col, format: e.target.value }
                onChange(next)
              }}
            >
              <option value="text">文本</option>
              <option value="number">数字</option>
              <option value="percent">百分比</option>
              <option value="time">时间</option>
            </select>
          )}
          <button
            className="icon-btn"
            onClick={() => onChange(columns.filter((_, ci) => ci !== i))}
            title="删除列"
          >
            <Icon name="close" size={12} />
          </button>
        </div>
      ))}
    </div>
  )
}

function kindLabel(kind: string): string {
  const map: Record<string, string> = {
    rect: '矩形',
    ellipse: '椭圆',
    line: '直线',
    text: '文本',
    image: '图片',
    group: '分组',
    kpi: '指标卡',
    barChart: '柱状图',
    lineChart: '折线图',
    pieChart: '环形图',
    radarChart: '雷达图',
    gauge: '仪表盘',
    table: '表格',
    progress: '进度条',
    ticker: '滚动列表',
    clock: '时钟',
    deco: '装饰面板',
  }
  return map[kind] || kind
}
