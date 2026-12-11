import { useEditor } from '../store/editor'
import { PALETTE } from '../engine/registry'
import { KindIcon, Icon } from './Icons'

const GROUPS: ('基础图形' | '数据组件' | '辅助元素')[] = ['基础图形', '数据组件', '辅助元素']

export function Palette() {
  const addNode = useEditor((s) => s.addNode)
  const datasets = useEditor((s) => s.datasets)

  return (
    <div className="panel-body palette">
      {GROUPS.map((group) => (
        <div key={group}>
          <div className="palette-group-title">{group}</div>
          <div className="palette-grid">
            {PALETTE.filter((p) => p.group === group).map((item) => (
              <button
                key={item.kind}
                className="palette-item"
                title={item.hint}
                onClick={() => addNode(item.kind)}
              >
                <KindIcon kind={item.kind} size={20} />
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="hint" style={{ padding: '14px 4px 4px' }}>
        <Icon name="spark" size={11} /> 点击加入画布;数据组件会自动绑定数据集
        {datasets.length ? `(${datasets.length} 个可用)` : '(暂无数据集)'}
      </div>
    </div>
  )
}
