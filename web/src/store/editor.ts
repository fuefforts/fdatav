import { create } from 'zustand'
import type { Dataset, Layer, SceneDoc, SceneNode, Style, Vec } from '../types'
import { createNode, PALETTE } from '../engine/registry'
import { defaultTheme, emptyStyle } from '../types'

const HISTORY_LIMIT = 80

let idSeq = 0
const genId = (p: string) => `${p}_${Date.now().toString(36).slice(-4)}${(idSeq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`

function emptyDoc(): SceneDoc {
  return {
    id: 'sc_placeholder',
    name: '未命名大屏',
    width: 1920,
    height: 1080,
    background: { type: 'solid', color: '#050B17' },
    gridSize: 8,
    showGrid: true,
    theme: defaultTheme(),
    layers: [
      { id: 'l_bg', name: '背景层', visible: true, locked: false, opacity: 1, blend: 'source-over', nodes: [] },
      { id: 'l_data', name: '数据层', visible: true, locked: false, opacity: 1, blend: 'source-over', nodes: [] },
    ],
  }
}

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error'

export interface EditorState {
  doc: SceneDoc
  screenId: string | null
  version: number
  loaded: boolean
  datasets: Dataset[]
  selectedIds: string[]
  activeLayerId: string
  hoverId: string | null
  zoom: number
  pan: Vec
  past: SceneDoc[]
  future: SceneDoc[]
  clipboard: SceneNode[]
  dirty: boolean
  saveStatus: SaveStatus
  saveError: string | null
  lastSavedAt: number | null
  showRulers: boolean
  snapEnabled: boolean
  gridSnap: boolean
  inspectorTab: 'props' | 'style' | 'data' | 'anim'

  /* ---- 载入 ---- */
  loadDoc: (id: string, doc: SceneDoc, version: number) => void
  setDatasets: (d: Dataset[]) => void
  setVersion: (v: number) => void
  markSaved: (status: SaveStatus, error?: string | null, version?: number) => void

  /* ---- 选择 ---- */
  select: (ids: string[], mode?: 'replace' | 'add' | 'toggle') => void
  selectAll: () => void
  clearSelection: () => void
  setHover: (id: string | null) => void
  setActiveLayer: (id: string) => void
  setInspectorTab: (tab: EditorState['inspectorTab']) => void

  /* ---- 历史 ---- */
  beginGesture: () => void
  undo: () => void
  redo: () => void

  /* ---- 节点 ---- */
  addNode: (kind: SceneNode['kind'], box?: Partial<{ x: number; y: number; w: number; h: number }>, layerId?: string) => string | null
  /** 清空画布：删除所有图层里的元素（图层保留，可撤销） */
  clearCanvas: () => void
  /** 清空指定图层里的元素 */
  clearLayer: (layerId: string) => void
  updateNodes: (ids: string[], mutator: (n: SceneNode) => void, opts?: { history?: boolean }) => void
  updateNode: (id: string, patch: Partial<SceneNode>, opts?: { history?: boolean }) => void
  updateProps: (id: string, patch: Record<string, any>) => void
  updateStyle: (id: string, patch: Partial<Style>) => void
  /** 合并连续输入的通用字段更新(位置/尺寸/旋转等) */
  patchNode: (id: string, patch: Partial<SceneNode>) => void
  setBox: (id: string, box: { x: number; y: number; w: number; h: number }, opts?: { history?: boolean }) => void
  deleteSelected: () => void
  duplicateSelected: () => void
  copySelected: () => void
  paste: () => void
  align: (mode: 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom') => void
  distribute: (axis: 'h' | 'v') => void
  reorder: (mode: 'front' | 'back' | 'forward' | 'backward') => void
  group: () => void
  ungroup: () => void
  /** 组内元素挪动后，重算组的包围盒（视觉位置不变，不单独记历史） */
  fitGroupToChildren: (groupId: string) => void
  fitToCanvas: () => void
  moveNodeToLayer: (nodeId: string, layerId: string) => void

  /* ---- 图层 ---- */
  addLayer: (name?: string) => void
  updateLayer: (id: string, patch: Partial<Layer>) => void
  deleteLayer: (id: string) => void
  moveLayer: (id: string, dir: -1 | 1) => void
  reorderLayer: (from: number, to: number) => void

  /* ---- 文档 ---- */
  setDoc: (patch: Partial<SceneDoc>) => void
  setBackground: (bg: SceneDoc['background']) => void
  toggleGrid: () => void

  /* ---- 视图 ---- */
  setZoom: (z: number, anchor?: Vec) => void
  setPan: (p: Vec) => void
  setView: (zoom: number, pan: Vec) => void
  setShowRulers: (v: boolean) => void
  setSnap: (v: boolean, grid?: boolean) => void
}

/** 深度遍历节点 */
export function mapNodes(nodes: SceneNode[], fn: (n: SceneNode) => void): void {
  for (const n of nodes) {
    fn(n)
    if (n.children) mapNodes(n.children, fn)
  }
}

function findIn(nodes: SceneNode[], id: string): SceneNode | null {
  for (const n of nodes) {
    if (n.id === id) return n
    if (n.children) {
      const f = findIn(n.children, id)
      if (f) return f
    }
  }
  return null
}

/**
 * 取选中的节点。组内子元素也能被选中（Alt 点击 / 图层面板展开组），
 * 因此这里递归查找，并带回父节点与祖先原点偏移（拷贝时换算出世界坐标）。
 */
function selectedNodes(
  doc: SceneDoc,
  ids: string[]
): { node: SceneNode; layer: Layer; parent: SceneNode | null; offset: Vec }[] {
  const set = new Set(ids)
  const out: { node: SceneNode; layer: Layer; parent: SceneNode | null; offset: Vec }[] = []
  const walk = (nodes: SceneNode[], layer: Layer, parent: SceneNode | null, ox: number, oy: number) => {
    for (const n of nodes) {
      if (set.has(n.id)) {
        // 父节点本身也被选中时不再单独列出子节点，避免重复克隆
        out.push({ node: n, layer, parent, offset: { x: ox, y: oy } })
        continue
      }
      if (n.children?.length) walk(n.children, layer, n, ox + n.x, oy + n.y)
    }
  }
  for (const layer of doc.layers) walk(layer.nodes, layer, null, 0, 0)
  return out
}

const uid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 10)}`

export const useEditor = create<EditorState>((set, get) => {
  // 连续输入(打字、拖动滑杆)合并为一条历史记录
  let lastKey: string | null = null
  let lastAt = 0

  /** 带一次历史记录的文档变更 */
  const commit = (mutator: (doc: SceneDoc) => void, history = true, coalesceKey?: string) => {
    set((s) => {
      const doc = structuredClone(s.doc)
      mutator(doc)
      const now = Date.now()
      const coalesce = !!coalesceKey && coalesceKey === lastKey && now - lastAt < 800
      lastKey = coalesceKey ?? null
      lastAt = now
      return {
        doc,
        past: history && !coalesce ? [...s.past, s.doc].slice(-HISTORY_LIMIT) : s.past,
        future: history ? [] : s.future,
        dirty: true,
      }
    })
  }

  return {
    doc: emptyDoc(),
    screenId: null,
    version: 1,
    loaded: false,
    datasets: [],
    selectedIds: [],
    activeLayerId: 'l_data',
    hoverId: null,
    zoom: 0.5,
    pan: { x: 0, y: 0 },
    past: [],
    future: [],
    clipboard: [],
    dirty: false,
    saveStatus: 'idle',
    saveError: null,
    lastSavedAt: null,
    showRulers: true,
    snapEnabled: true,
    gridSnap: false,
    inspectorTab: 'props',

    loadDoc: (id, doc, version) =>
      set({
        doc,
        screenId: id,
        version,
        loaded: true,
        selectedIds: [],
        activeLayerId: doc.layers[doc.layers.length - 1]?.id ?? 'l_data',
        past: [],
        future: [],
        dirty: false,
        saveStatus: 'idle',
        saveError: null,
        lastSavedAt: null,
      }),

    setDatasets: (datasets) => set({ datasets }),
    setVersion: (version) => set({ version }),
    markSaved: (saveStatus, saveError = null, version) =>
      set((s) => ({
        saveStatus,
        saveError,
        version: version ?? s.version,
        dirty: saveStatus === 'saved' ? false : s.dirty,
        lastSavedAt: saveStatus === 'saved' ? Date.now() : s.lastSavedAt,
      })),

    select: (ids, mode = 'replace') =>
      set((s) => {
        if (mode === 'replace') return { selectedIds: ids }
        if (mode === 'add') return { selectedIds: Array.from(new Set([...s.selectedIds, ...ids])) }
        const next = new Set(s.selectedIds)
        for (const id of ids) (next.has(id) ? next.delete(id) : next.add(id))
        return { selectedIds: Array.from(next) }
      }),

    selectAll: () =>
      set((s) => ({
        selectedIds: s.doc.layers
          .filter((l) => l.visible && !l.locked)
          .flatMap((l) => l.nodes.map((n) => n.id)),
      })),

    clearSelection: () => set({ selectedIds: [] }),
    setHover: (hoverId) => set({ hoverId }),
    setActiveLayer: (activeLayerId) => set({ activeLayerId }),
    setInspectorTab: (inspectorTab) => set({ inspectorTab }),

    beginGesture: () =>
      set((s) => ({ past: [...s.past, s.doc].slice(-HISTORY_LIMIT), future: [], dirty: true })),

    undo: () =>
      set((s) => {
        if (!s.past.length) return {}
        const previous = s.past[s.past.length - 1]
        return {
          doc: previous,
          past: s.past.slice(0, -1),
          future: [s.doc, ...s.future].slice(0, HISTORY_LIMIT),
          selectedIds: s.selectedIds.filter((id) =>
            previous.layers.some((l) => l.nodes.some((n) => n.id === id))
          ),
          dirty: true,
        }
      }),

    redo: () =>
      set((s) => {
        if (!s.future.length) return {}
        const next = s.future[0]
        return {
          doc: next,
          past: [...s.past, s.doc].slice(-HISTORY_LIMIT),
          future: s.future.slice(1),
          dirty: true,
        }
      }),

    addNode: (kind, box, layerId) => {
      const s = get()
      const doc = s.doc
      const targetLayerId = layerId || s.activeLayerId || doc.layers[doc.layers.length - 1]?.id
      const layer = doc.layers.find((l) => l.id === targetLayerId)
      if (!layer || layer.locked) return null
      const item = PALETTE.find((p) => p.kind === kind)
      const w = box?.w ?? item?.w ?? 200
      const h = box?.h ?? item?.h ?? 120
      const node = createNode(
        kind,
        {
          x: box?.x ?? Math.round(doc.width / 2 - w / 2 + (Math.random() * 40 - 20)),
          y: box?.y ?? Math.round(doc.height / 2 - h / 2 + (Math.random() * 40 - 20)),
          w,
          h,
        },
        item?.label
      )
      // 数据组件自动绑定第一个数据集,开箱即有内容
      // 图表类组件自动绑定数据集;指标卡 / 仪表盘这类"单值"组件默认用自己的静态值,
      // 避免自动聚合出一个没有业务含义的数字
      if (['barChart', 'lineChart', 'pieChart', 'radarChart', 'table', 'progress', 'ticker'].includes(kind)) {
        const ds = s.datasets[0]
        if (ds) node.data = { mode: 'dataset', datasetId: ds.id, refreshMs: 0 }
      }
      commit((d) => {
        const l = d.layers.find((x) => x.id === layer.id)
        if (l) l.nodes.push(node)
      })
      set({ selectedIds: [node.id] })
      return node.id
    },

    updateNodes: (ids, mutator, opts = { history: true }) =>
      commit((doc) => {
        const setIds = new Set(ids)
        // 递归：组可以套组，子元素在任何深度都要能被改到
        const walk = (nodes: SceneNode[]) => {
          for (const n of nodes) {
            if (setIds.has(n.id)) mutator(n)
            if (n.children?.length) walk(n.children)
          }
        }
        for (const layer of doc.layers) walk(layer.nodes)
      }, opts.history !== false),

    updateNode: (id, patch, opts) =>
      get().updateNodes([id], (n) => Object.assign(n, patch), opts),

    updateProps: (id, patch) =>
      commit(
        (doc) => {
          for (const layer of doc.layers) {
            const n = findIn(layer.nodes, id)
            if (n) {
              n.props = { ...n.props, ...patch }
              break
            }
          }
        },
        true,
        `props:${id}`
      ),

    updateStyle: (id, patch) =>
      commit(
        (doc) => {
          for (const layer of doc.layers) {
            const n = findIn(layer.nodes, id)
            if (n) {
              n.style = { ...n.style, ...patch }
              break
            }
          }
        },
        true,
        `style:${id}`
      ),

    patchNode: (id, patch) =>
      commit(
        (doc) => {
          for (const layer of doc.layers) {
            const n = findIn(layer.nodes, id)
            if (n) {
              Object.assign(n, patch)
              break
            }
          }
        },
        true,
        `node:${id}`
      ),

    setBox: (id, box, opts) =>
      commit((doc) => {
        for (const layer of doc.layers) {
          const n = findIn(layer.nodes, id)
          if (!n) continue
          if (n.kind === 'group' && n.children?.length && n.w > 0 && n.h > 0) {
            // 分组缩放:子节点按比例跟随
            const sx = n.w === 0 ? 1 : box.w / n.w
            const sy = n.h === 0 ? 1 : box.h / n.h
            for (const c of n.children) {
              c.x *= sx
              c.y *= sy
              c.w *= sx
              c.h *= sy
            }
          }
          Object.assign(n, box)
          break
        }
      }, opts?.history !== false),

    clearCanvas: () => {
      const s = get()
      if (!s.doc.layers.some((l) => l.nodes.length)) return
      commit((doc) => {
        for (const layer of doc.layers) layer.nodes = []
      })
      set({ selectedIds: [], hoverId: null })
    },

    clearLayer: (layerId) => {
      const layer = get().doc.layers.find((l) => l.id === layerId)
      if (!layer || !layer.nodes.length) return
      commit((doc) => {
        const target = doc.layers.find((l) => l.id === layerId)
        if (target) target.nodes = []
      })
      set({ selectedIds: [], hoverId: null })
    },

    deleteSelected: () => {
      const ids = new Set(get().selectedIds)
      if (!ids.size) return
      commit((doc) => {
        const prune = (nodes: SceneNode[]): SceneNode[] => {
          const out: SceneNode[] = []
          for (const n of nodes) {
            if (ids.has(n.id)) continue
            if (n.children) {
              n.children = prune(n.children)
              // 组里的元素删光了，这个组也没有存在的意义
              if (n.kind === 'group' && n.children.length === 0) continue
            }
            out.push(n)
          }
          return out
        }
        for (const layer of doc.layers) layer.nodes = prune(layer.nodes)
      })
      set({ selectedIds: [] })
    },

    duplicateSelected: () => {
      const s = get()
      const picked = selectedNodes(s.doc, s.selectedIds)
      if (!picked.length) return
      const newIds: string[] = []
      const cloneTree = (n: SceneNode, offset: number): SceneNode => ({
        ...structuredClone(n),
        id: uid('n'),
        x: n.x + offset,
        y: n.y + offset,
        children: n.children?.map((c) => cloneTree(c, 0)),
      })
      commit((doc) => {
        for (const { node, layer, parent } of picked) {
          const clone = cloneTree(node, 24)
          newIds.push(clone.id)
          const target = doc.layers.find((l) => l.id === layer.id)
          if (!target) continue
          const into = parent ? findIn(target.nodes, parent.id) : null
          if (into?.children) into.children.push(clone)
          else target.nodes.push(clone)
        }
      })
      set({ selectedIds: newIds })
    },

    copySelected: () => {
      const s = get()
      const picked = selectedNodes(s.doc, s.selectedIds)
      set({
        clipboard: picked.map((p) => {
          const c = structuredClone(p.node)
          c.x += p.offset.x
          c.y += p.offset.y
          return c
        }),
      })
    },

    paste: () => {
      const { clipboard, activeLayerId } = get()
      if (!clipboard.length) return
      const newIds: string[] = []
      const cloneTree = (n: SceneNode): SceneNode => ({
        ...structuredClone(n),
        id: uid('n'),
        x: n.x + 32,
        y: n.y + 32,
        children: n.children?.map(cloneTree),
      })
      commit((doc) => {
        const layer = doc.layers.find((l) => l.id === activeLayerId) || doc.layers[doc.layers.length - 1]
        if (!layer) return
        for (const n of clipboard) {
          const clone = cloneTree(n)
          newIds.push(clone.id)
          layer.nodes.push(clone)
        }
      })
      set({ selectedIds: newIds })
    },

    align: (mode) => {
      const s = get()
      const picked = selectedNodes(s.doc, s.selectedIds)
      if (picked.length < 1) return
      const bounds = picked.map((p) => ({ x: p.node.x, y: p.node.y, w: p.node.w, h: p.node.h }))
      const minX = Math.min(...bounds.map((b) => b.x))
      const maxX = Math.max(...bounds.map((b) => b.x + b.w))
      const minY = Math.min(...bounds.map((b) => b.y))
      const maxY = Math.max(...bounds.map((b) => b.y + b.h))
      const ids = new Set(s.selectedIds)
      commit((doc) => {
        for (const layer of doc.layers) {
          for (const n of layer.nodes) {
            if (!ids.has(n.id)) continue
            // 单个元素对齐到画板
            if (picked.length === 1) {
              if (mode === 'left') n.x = 0
              if (mode === 'hcenter') n.x = Math.round(doc.width / 2 - n.w / 2)
              if (mode === 'right') n.x = doc.width - n.w
              if (mode === 'top') n.y = 0
              if (mode === 'vcenter') n.y = Math.round(doc.height / 2 - n.h / 2)
              if (mode === 'bottom') n.y = doc.height - n.h
            } else {
              if (mode === 'left') n.x = minX
              if (mode === 'hcenter') n.x = minX + (maxX - minX) / 2 - n.w / 2
              if (mode === 'right') n.x = maxX - n.w
              if (mode === 'top') n.y = minY
              if (mode === 'vcenter') n.y = minY + (maxY - minY) / 2 - n.h / 2
              if (mode === 'bottom') n.y = maxY - n.h
            }
            n.x = Math.round(n.x)
            n.y = Math.round(n.y)
          }
        }
      })
    },

    distribute: (axis) => {
      const s = get()
      const picked = selectedNodes(s.doc, s.selectedIds)
      if (picked.length < 3) return
      const sorted = [...picked].sort((a, b) => (axis === 'h' ? a.node.x - b.node.x : a.node.y - b.node.y))
      const first = sorted[0].node
      const last = sorted[sorted.length - 1].node
      const total = axis === 'h' ? last.x + last.w - first.x : last.y + last.h - first.y
      const used = sorted.reduce((a, p) => a + (axis === 'h' ? p.node.w : p.node.h), 0)
      const gap = (total - used) / (sorted.length - 1)
      let cursor = axis === 'h' ? first.x : first.y
      const ids = new Set(sorted.map((p) => p.node.id))
      const positions = new Map<string, number>()
      for (const p of sorted) {
        positions.set(p.node.id, Math.round(cursor))
        cursor += (axis === 'h' ? p.node.w : p.node.h) + gap
      }
      commit((doc) => {
        for (const layer of doc.layers) {
          for (const n of layer.nodes) {
            if (!ids.has(n.id)) continue
            const pos = positions.get(n.id)
            if (pos == null) continue
            if (axis === 'h') n.x = pos
            else n.y = pos
          }
        }
      })
    },

    reorder: (mode) => {
      const s = get()
      const ids = new Set(s.selectedIds)
      if (!ids.size) return
      commit((doc) => {
        for (const layer of doc.layers) {
          const picked = layer.nodes.filter((n) => ids.has(n.id))
          if (!picked.length) continue
          const rest = layer.nodes.filter((n) => !ids.has(n.id))
          if (mode === 'front') layer.nodes = [...rest, ...picked]
          else if (mode === 'back') layer.nodes = [...picked, ...rest]
          else if (mode === 'forward') {
            const arr = [...layer.nodes]
            for (let i = arr.length - 2; i >= 0; i--) {
              if (ids.has(arr[i].id) && !ids.has(arr[i + 1].id)) {
                ;[arr[i], arr[i + 1]] = [arr[i + 1], arr[i]]
              }
            }
            layer.nodes = arr
          } else {
            const arr = [...layer.nodes]
            for (let i = 1; i < arr.length; i++) {
              if (ids.has(arr[i].id) && !ids.has(arr[i - 1].id)) {
                ;[arr[i], arr[i - 1]] = [arr[i - 1], arr[i]]
              }
            }
            layer.nodes = arr
          }
        }
      })
    },

    group: () => {
      const s = get()
      const entries: { node: SceneNode; layer: Layer }[] = []
      const ids = new Set(s.selectedIds)
      for (const layer of s.doc.layers) {
        for (const n of layer.nodes) if (ids.has(n.id)) entries.push({ node: n, layer })
      }
      if (entries.length < 2) return
      const minX = Math.min(...entries.map((e) => e.node.x))
      const minY = Math.min(...entries.map((e) => e.node.y))
      const maxX = Math.max(...entries.map((e) => e.node.x + e.node.w))
      const maxY = Math.max(...entries.map((e) => e.node.y + e.node.h))
      const groupId = uid('g')
      const targetLayerId = entries[entries.length - 1].layer.id

      commit((doc) => {
        const setIds = new Set(entries.map((e) => e.node.id))
        for (const layer of doc.layers) {
          layer.nodes = layer.nodes.filter((n) => !setIds.has(n.id))
        }
        const target = doc.layers.find((l) => l.id === targetLayerId)
        if (!target) return
        target.nodes.push({
          id: groupId,
          kind: 'group',
          name: '分组',
          x: minX,
          y: minY,
          w: maxX - minX,
          h: maxY - minY,
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
          style: emptyStyle(),
          props: {},
          children: entries.map((e) => ({ ...e.node, x: e.node.x - minX, y: e.node.y - minY })),
        })
      })
      set({ selectedIds: [groupId] })
    },

    fitGroupToChildren: (groupId) =>
      commit((doc) => {
        let group: SceneNode | null = null
        for (const layer of doc.layers) {
          const g = findIn(layer.nodes, groupId)
          if (g) {
            group = g
            break
          }
        }
        // 旋转过的组按包围盒重排会漂移，交给用户手动处理
        if (!group || group.kind !== 'group' || !group.children?.length || group.rotation) return
        const g = group
        const kids = g.children ?? []
        let minX = Infinity
        let minY = Infinity
        let maxX = -Infinity
        let maxY = -Infinity
        for (const c of kids) {
          minX = Math.min(minX, c.x)
          minY = Math.min(minY, c.y)
          maxX = Math.max(maxX, c.x + c.w)
          maxY = Math.max(maxY, c.y + c.h)
        }
        if (!Number.isFinite(minX)) return
        const exact = Math.abs(minX) < 0.5 && Math.abs(minY) < 0.5
        if (exact && Math.abs(g.w - (maxX - minX)) < 0.5 && Math.abs(g.h - (maxY - minY)) < 0.5) return
        for (const c of kids) {
          c.x -= minX
          c.y -= minY
        }
        g.x += minX
        g.y += minY
        g.w = maxX - minX
        g.h = maxY - minY
      }, false),

    fitToCanvas: () =>
      commit((doc) => {
        const margin = 24
        const tops: SceneNode[] = []
        for (const l of doc.layers) for (const n of l.nodes) tops.push(n)
        if (!tops.length) return
        let minX = Infinity
        let minY = Infinity
        let maxX = -Infinity
        let maxY = -Infinity
        for (const n of tops) {
          minX = Math.min(minX, n.x)
          minY = Math.min(minY, n.y)
          maxX = Math.max(maxX, n.x + n.w)
          maxY = Math.max(maxY, n.y + n.h)
        }
        const bw = Math.max(1, maxX - minX)
        const bh = Math.max(1, maxY - minY)
        const scale = Math.min((doc.width - margin * 2) / bw, (doc.height - margin * 2) / bh)
        if (!Number.isFinite(scale) || scale <= 0) return
        const offX = (doc.width - bw * scale) / 2
        const offY = (doc.height - bh * scale) / 2
        const scaleProps = (n: SceneNode, k: number) => {
          if (n.kind === 'text' && n.props) {
            n.props = { ...n.props, fontSize: Math.max(8, Math.round((Number(n.props.fontSize) || 14) * k)) }
          }
          if (n.style && Number(n.style.strokeWidth) > 0) {
            n.style.strokeWidth = Math.max(0.5, Math.round(Number(n.style.strokeWidth) * k * 10) / 10)
          }
          if (n.children?.length) for (const c of n.children) scaleProps(c, k)
        }
        for (const n of tops) {
          n.x = Math.round((n.x - minX) * scale + offX)
          n.y = Math.round((n.y - minY) * scale + offY)
          n.w = Math.max(1, Math.round(n.w * scale))
          n.h = Math.max(1, Math.round(n.h * scale))
          scaleProps(n, scale)
          // 组内元素是组本地坐标，跟着一起缩放
          if (n.children?.length) {
            for (const c of n.children) {
              c.x = Math.round(c.x * scale)
              c.y = Math.round(c.y * scale)
              c.w = Math.max(1, Math.round(c.w * scale))
              c.h = Math.max(1, Math.round(c.h * scale))
            }
          }
        }
      }),

    ungroup: () => {
      const s = get()
      const ids = new Set(s.selectedIds)
      const groups: { group: SceneNode; layerId: string }[] = []
      for (const layer of s.doc.layers) {
        for (const n of layer.nodes) {
          if (ids.has(n.id) && n.kind === 'group' && n.children?.length) groups.push({ group: n, layerId: layer.id })
        }
      }
      if (!groups.length) return
      const newIds: string[] = []
      commit((doc) => {
        for (const { group, layerId } of groups) {
          const layer = doc.layers.find((l) => l.id === layerId)
          if (!layer) continue
          const idx = layer.nodes.findIndex((n) => n.id === group.id)
          if (idx < 0) continue
          const children = (group.children || []).map((c) => ({
            ...c,
            x: c.x + group.x,
            y: c.y + group.y,
            rotation: c.rotation + group.rotation,
          }))
          layer.nodes.splice(idx, 1, ...children)
          newIds.push(...children.map((c) => c.id))
        }
      })
      set({ selectedIds: newIds })
    },

    moveNodeToLayer: (nodeId, layerId) => {
      commit((doc) => {
        let node: SceneNode | null = null
        for (const layer of doc.layers) {
          const idx = layer.nodes.findIndex((n) => n.id === nodeId)
          if (idx >= 0) {
            node = layer.nodes.splice(idx, 1)[0]
            break
          }
        }
        const target = doc.layers.find((l) => l.id === layerId)
        if (node && target) target.nodes.push(node)
      })
    },

    addLayer: (name) => {
      const id = uid('l')
      commit((doc) => {
        doc.layers.push({
          id,
          name: name || `图层 ${doc.layers.length + 1}`,
          visible: true,
          locked: false,
          opacity: 1,
          blend: 'source-over',
          nodes: [],
        })
      })
      set({ activeLayerId: id })
    },

    updateLayer: (id, patch) => commit((doc) => {
      const layer = doc.layers.find((l) => l.id === id)
      if (layer) Object.assign(layer, patch)
    }),

    deleteLayer: (id) => {
      const s = get()
      if (s.doc.layers.length <= 1) return
      commit((doc) => {
        doc.layers = doc.layers.filter((l) => l.id !== id)
      })
      const removed = s.doc.layers.find((l) => l.id === id)
      const remaining = s.doc.layers.filter((l) => l.id !== id)
      set({
        activeLayerId: remaining[remaining.length - 1]?.id ?? '',
        selectedIds: s.selectedIds.filter((sid) => !removed?.nodes.some((n) => n.id === sid)),
      })
    },

    moveLayer: (id, dir) => commit((doc) => {
      const idx = doc.layers.findIndex((l) => l.id === id)
      const to = idx + dir
      if (idx < 0 || to < 0 || to >= doc.layers.length) return
      const [layer] = doc.layers.splice(idx, 1)
      doc.layers.splice(to, 0, layer)
    }),

    reorderLayer: (from, to) => commit((doc) => {
      if (from === to) return
      const [layer] = doc.layers.splice(from, 1)
      doc.layers.splice(to, 0, layer)
    }),

    setDoc: (patch) => commit((doc) => Object.assign(doc, patch), false),
    setBackground: (bg) => commit((doc) => {
      doc.background = bg
    }),
    toggleGrid: () => commit((doc) => {
      doc.showGrid = !doc.showGrid
    }, false),

    setZoom: (z, anchor) =>
      set((s) => {
        const zoom = Math.min(Math.max(z, 0.05), 8)
        if (!anchor) return { zoom }
        // 以锚点为中心缩放
        const worldX = (anchor.x - s.pan.x) / s.zoom
        const worldY = (anchor.y - s.pan.y) / s.zoom
        return { zoom, pan: { x: anchor.x - worldX * zoom, y: anchor.y - worldY * zoom } }
      }),

    setPan: (pan) => set({ pan }),
    setView: (zoom, pan) => set({ zoom, pan }),
    setShowRulers: (showRulers) => set({ showRulers }),
    setSnap: (snapEnabled, gridSnap) => set((s) => ({ snapEnabled, gridSnap: gridSnap ?? s.gridSnap })),
  }
})

export const canUndo = (s: EditorState) => s.past.length > 0
export const canRedo = (s: EditorState) => s.future.length > 0
