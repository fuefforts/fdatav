import { useState } from 'react'
import { useEditor } from '../store/editor'
import { Scene2dDialog } from './Scene2dDialog'
import { PALETTE, type PaletteItem } from '../engine/registry'
import { KindIcon, Icon } from './Icons'
import { useHelp, type HelpContent } from '../store/help'

const GROUPS: ('基础图形' | '数据组件' | '辅助元素')[] = ['基础图形', '数据组件', '辅助元素']

function paletteHelp(item: PaletteItem, datasetCount: number): HelpContent {
  return {
    kicker: `${item.group} · 默认 ${item.w} × ${item.h}`,
    title: item.label,
    icon: <KindIcon kind={item.kind} size={16} />,
    desc: item.desc,
    rows: [
      { k: '场景', v: item.use },
      { k: '数据', v: item.dataHint ?? (item.needsData ? '可选：自带示例数据，可换真实数据集' : '无需数据') },
    ],
    note: item.kind === 'scene2d'
      ? '点一下弹出 2D 场景库，选一个整块嵌进画布；也可以当场粘贴 2d.le5le.com 链接拉取新场景。'
      : item.kind === 'topology'
      ? '点一下加入画布；节点与连线在右侧「属性」里用 JSON 维护，绑定数据集可以让状态实时变化。'
      : item.needsData
        ? '点一下加入画布，自带示例数据；到右侧「数据」标签页换成真实数据集即可。'
        : '点一下加入画布，在右侧「属性 / 样式」里调细节。',
  }
}

export function Palette() {
  const addNode = useEditor((s) => s.addNode)
  const updateProps = useEditor((s) => s.updateProps)
  const [sceneDialog, setSceneDialog] = useState(false)
  const datasets = useEditor((s) => s.datasets)
  const show = useHelp((s) => s.show)
  const hide = useHelp((s) => s.hide)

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
                onClick={() => {
                  if (item.kind === 'scene2d') {
                    hide()
                    setSceneDialog(true)
                    return
                  }
                  addNode(item.kind)
                  hide()
                }}
                onMouseEnter={(e) =>
                  show({ el: e.currentTarget, content: paletteHelp(item, datasets.length), delay: 300, origin: 'palette' })
                }
                onMouseLeave={hide}
                onFocus={(e) =>
                  show({ el: e.currentTarget, content: paletteHelp(item, datasets.length), delay: 0, origin: 'palette' })
                }
                onBlur={hide}
              >
                <KindIcon kind={item.kind} size={20} />
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
      {sceneDialog && (
        <Scene2dDialog
          onClose={() => setSceneDialog(false)}
          onPick={(picked) => {
            setSceneDialog(false)
            const id = addNode('scene2d')
            if (id) {
              updateProps(id, {
                sceneId: picked.id,
                sceneName: picked.name,
                scene: picked.doc,
                fit: 'contain',
              })
            }
          }}
        />
      )}

      <div className="hint" style={{ padding: '14px 4px 4px' }}>
        <Icon name="spark" size={11} /> 点击加入画布；数据组件会自动绑定数据集
        {datasets.length ? `（${datasets.length} 个可用）` : '（暂无数据集）'}
        <div style={{ marginTop: 6, opacity: 0.7 }}>鼠标停在组件上可以看到它的作用。</div>
      </div>
    </div>
  )
}
