import { useEffect, useMemo, useRef } from 'react'
import type { SceneDoc } from '../types'
import { useDataStore } from '../store/data'

/**
 * 收集文档中所有数据集绑定,按各节点要求的 refreshMs 定时拉取。
 * 依赖键做字符串化,避免每次拖动都重新建立轮询。
 */
export function useSceneData(doc: SceneDoc | null): Record<string, string> {
  const fetchFrame = useDataStore((s) => s.fetchFrame)

  const bindings = useMemo(() => {
    const map = new Map<string, number>()
    if (!doc) return []
    const walk = (nodes: any[]) => {
      for (const n of nodes) {
        if (n.data?.mode === 'dataset' && n.data.datasetId) {
          const prev = map.get(n.data.datasetId)
          const refresh = Number(n.data.refreshMs) || 0
          map.set(n.data.datasetId, prev == null ? refresh : Math.min(prev || Infinity, refresh || Infinity) || 0)
        }
        if (n.children) walk(n.children)
      }
    }
    for (const layer of doc.layers) walk(layer.nodes)
    return Array.from(map.entries()).map(([id, refreshMs]) => ({ id, refreshMs }))
  }, [doc])

  const key = bindings.map((b) => `${b.id}:${b.refreshMs}`).join('|')

  useEffect(() => {
    if (!bindings.length) return
    const timers: ReturnType<typeof setInterval>[] = []
    for (const b of bindings) {
      fetchFrame(b.id)
      if (b.refreshMs > 0) {
        timers.push(setInterval(() => fetchFrame(b.id), Math.max(1000, b.refreshMs)))
      }
    }
    return () => timers.forEach(clearInterval)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const errors = useDataStore((s) => s.errors)
  return errors
}
