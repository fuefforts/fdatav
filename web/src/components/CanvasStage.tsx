import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { SceneNode, Vec } from '../types'
import { useEditor } from '../store/editor'
import { useDataStore } from '../store/data'
import { ImageStore, type RenderEnv } from '../engine/env'
import { collectSelected, renderStage, handlePoints, toScreen, toWorld, type Viewport } from '../engine/render'
import { DEG, nodeCenter, normalizeAngle, localToWorld, worldToLocal, round, nodeAABB } from '../engine/geometry'
import { hitTest, findNodeInDoc } from '../engine/hit'
import { computeSnap } from '../engine/geometry'
import { useHelp } from '../store/help'
import { nodeHelp } from '../lib/helpContent'
import { cachedAnimated, detectAnimated, hasDetection } from '../lib/animated'

type Drag =
  | {
      mode: 'move'
      ids: string[]
      start: Vec
      /** 起始位置 + 祖先累计旋转（组内元素要把世界位移换算回组的局部坐标） */
      originals: Map<string, { x: number; y: number; rot: number }>
      moved: boolean
      /** 拖动对象里有组内元素时关掉吸附（吸附用的是世界坐标包围盒） */
      nested: boolean
    }
  | {
      mode: 'resize'
      id: string
      handle: string
      snap: SceneNode
      anchorWorld: Vec
      started: boolean
    }
  | { mode: 'rotate'; id: string; center: Vec; startAngle: number; startRotation: number; started: boolean }
  | { mode: 'marquee'; start: Vec; additive: boolean }
  | { mode: 'pan'; startScreen: Vec; startPan: Vec }

interface Props {
  editor?: boolean
  /** 预览模式下的固定缩放策略：fit=完整显示（留边）/ cover=铺满（裁掉超出部分） / none=不动 */
  fitMode?: 'fit' | 'cover' | 'stretch' | 'none'
}

export function CanvasStage({ editor = true, fitMode = 'fit' }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const imageStore = useRef(new ImageStore())
  const ages = useRef(new Map<string, number>())
  const sizeRef = useRef({ w: 0, h: 0 })
  const fittedRef = useRef(false)
  const dragRef = useRef<Drag | null>(null)
  const spaceRef = useRef(false)
  const guidesRef = useRef<any[]>([])
  const marqueeRef = useRef<{ x: number; y: number; w: number; h: number } | null>(null)
  const [cursor, setCursor] = useState('default')
  // stretch 模式（发布页铺满）：非等比缩放，独立于编辑器的 zoom/pan
  const [stretch, setStretch] = useState<{ sx: number; sy: number } | null>(null)
  const stretchRef = useRef<{ sx: number; sy: number } | null>(null)
  const [editing, setEditing] = useState<{ id: string; rect: { x: number; y: number; w: number; h: number }; value: string } | null>(null)
  // 同步镜像:blur 与最后一次输入可能发生在同一轮事件里,必须立刻拿到最新值
  const editingRef = useRef<typeof editing>(null)
  editingRef.current = editing

  const showRulers = useEditor((s) => (editor ? s.showRulers : false))
  const snapEnabled = useEditor((s) => s.snapEnabled)
  const gridSnap = useEditor((s) => s.gridSnap)
  const hoverId = useEditor((s) => (editor ? s.hoverId : null))

  // 画布悬停解释：指针最后一次位置（卡片钉在指针旁边，不跟手重绘）
  const pointerRef = useRef<{ x: number; y: number } | null>(null)
  const pointerInsideRef = useRef(false)
  const showHelp = useHelp((s) => s.show)
  const hideHelp = useHelp((s) => s.hide)

  useEffect(() => {
    if (!editor) return
    const st = useEditor.getState()
    // 指针不在画布上（例如在左侧图层列表里悬停）时，不要抢别人的说明卡
    if (!pointerInsideRef.current) {
      if (useHelp.getState().tip?.origin === 'canvas') hideHelp()
      return
    }
    if (!hoverId || dragRef.current || spaceRef.current) {
      hideHelp()
      return
    }
    const found = findNodeInDoc(st.doc, hoverId)
    const p = pointerRef.current
    if (!found || !p) {
      hideHelp()
      return
    }
    showHelp({
      rect: { left: p.x + 16, top: p.y + 10, width: 0, height: 0 },
      content: nodeHelp(found.node, { layerName: found.layer.name, datasets: st.datasets }),
      delay: 460,
      placement: 'right',
      pinned: true,
      origin: 'canvas',
    })
  }, [hoverId, editor, showHelp, hideHelp])

  const getVp = useCallback((): Viewport => {
    const s = useEditor.getState()
    return { scale: s.zoom, tx: s.pan.x, ty: s.pan.y }
  }, [])

  const doFit = useCallback(() => {
    const doc = useEditor.getState().doc
    const { w, h } = sizeRef.current
    if (!w || !h) return
    const pad = editor ? 48 : 0
    if (fitMode === 'stretch' && !editor) {
      const sx = Math.max(0.02, (w - pad * 2) / doc.width)
      const sy = Math.max(0.02, (h - pad * 2) / doc.height)
      const v = { sx: round(sx, 5), sy: round(sy, 5) }
      stretchRef.current = v
      setStretch(v)
      useEditor.getState().setView(1, { x: 0, y: 0 })
      fittedRef.current = true
      return
    }
    stretchRef.current = null
    setStretch(null)
    const pick = fitMode === 'cover' ? Math.max : Math.min
    const scale = pick((w - pad * 2) / doc.width, (h - pad * 2) / doc.height)
    const s = Math.max(0.04, Math.min(scale, 4))
    useEditor.getState().setView(round(s, 4), {
      x: Math.round((w - doc.width * s) / 2),
      y: Math.round((h - doc.height * s) / 2),
    })
    fittedRef.current = true
  }, [editor, fitMode])

  /* ---------- 尺寸与自适应 ---------- */
  useEffect(() => {
    const el = wrapRef.current
    const canvas = canvasRef.current
    if (!el || !canvas) return
    const ro = new ResizeObserver(() => {
      const rect = el.getBoundingClientRect()
      const dpr = window.devicePixelRatio || 1
      sizeRef.current = { w: rect.width, h: rect.height }
      canvas.width = Math.max(1, Math.floor(rect.width * dpr))
      canvas.height = Math.max(1, Math.floor(rect.height * dpr))
      canvas.style.width = `${rect.width}px`
      canvas.style.height = `${rect.height}px`
      // 预览模式随窗口变化始终重新适配;编辑器只在首次进入时适配
      if ((!fittedRef.current || !editor) && fitMode !== 'none') doFit()
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [doFit, fitMode])

  useEffect(() => {
    const onFit = () => doFit()
    window.addEventListener('datav:fit', onFit)
    return () => window.removeEventListener('datav:fit', onFit)
  }, [doFit])

  // 切换大屏时重置入场动画与视图
  const docId = useEditor((s) => s.doc.id)
  const doc = useEditor((s) => s.doc)
  const zoom = useEditor((s) => s.zoom)
  const pan = useEditor((s) => s.pan)
  useEffect(() => {
    ages.current.clear()
    fittedRef.current = false
    if (fitMode !== 'none' && sizeRef.current.w) doFit()
  }, [docId, doFit, fitMode])

  /* ---------- 动图：canvas 只画第一帧，这里叠一层 <img> ---------- */
  const imageNodes = useMemo(
    () =>
      doc.layers
        .flatMap((l) => l.nodes)
        .filter((n) => n.kind === 'image' && n.visible !== false && n.props?.src),
    [doc]
  )
  const [animTick, setAnimTick] = useState(0)

  useEffect(() => {
    let alive = true
    const need = [...new Set(imageNodes.map((n) => String(n.props.src)))].filter((src) => !hasDetection(src))
    if (!need.length) return
    Promise.all(need.map(detectAnimated)).then(() => {
      if (alive) setAnimTick((t) => t + 1)
    })
    return () => {
      alive = false
    }
  }, [imageNodes])

  const animItems = useMemo(() => {
    const out: { id: string; src: string; left: number; top: number; w: number; h: number; rotation: number; opacity: number }[] = []
    for (const n of imageNodes) {
      const src = String(n.props.src)
      if (!cachedAnimated(src)) continue
      const kx = stretch ? stretch.sx : zoom
      const ky = stretch ? stretch.sy : zoom
      out.push({
        id: n.id,
        src,
        left: stretch ? n.x * kx : n.x * kx + pan.x,
        top: stretch ? n.y * ky : n.y * ky + pan.y,
        w: n.w * kx,
        h: n.h * ky,
        rotation: n.rotation || 0,
        opacity: n.opacity ?? 1,
      })
    }
    return out
    // animTick 用于检测结果回来以后触发重算
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageNodes, zoom, pan.x, pan.y, stretch, animTick])

  /* ---------- 渲染循环 ---------- */
  useEffect(() => {
    let raf = 0
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const draw = () => {
      raf = requestAnimationFrame(draw)
      if (document.visibilityState === 'hidden') return
      const s = useEditor.getState()
      const { w, h } = sizeRef.current
      if (!w || !h) return
      const dpr = window.devicePixelRatio || 1
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const st = stretchRef.current
      const vp = st
        ? { scale: 1, sx: st.sx, sy: st.sy, tx: 0, ty: 0 }
        : { scale: s.zoom, tx: s.pan.x, ty: s.pan.y }

      const env: RenderEnv = {
        now: Date.now(),
        t: performance.now(),
        data: useDataStore.getState().frames,
        theme: s.doc.theme,
        editor,
        scale: s.zoom,
        image: imageStore.current,
        hoverId: s.hoverId,
        selectedIds: new Set(s.selectedIds),
        ageOf: (id: string) => {
          const map = ages.current
          if (!map.has(id)) map.set(id, performance.now())
          return performance.now() - (map.get(id) as number)
        },
      }

      renderStage(ctx, s.doc, vp, env, {
        size: { width: w, height: h },
        overlay: {
          selectedIds: s.selectedIds,
          hoverId: s.hoverId,
          guides: guidesRef.current,
          marquee: marqueeRef.current,
        },
        showGrid: s.doc.showGrid && editor,
        showRulers,
      })
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [editor, showRulers])

  /* ---------- 键盘(空格平移) ---------- */
  useEffect(() => {
    if (!editor) return
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !isTyping(e.target)) {
        spaceRef.current = true
        setCursor('grab')
      }
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spaceRef.current = false
        setCursor('default')
      }
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [editor, fitMode])

  /* ---------- 坐标换算 ---------- */
  const toLocalScreen = (e: React.PointerEvent | PointerEvent): Vec => {
    const rect = canvasRef.current!.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  /** 单选节点；组内元素也返回，但调用方据 parent 判断能否直接变换 */
  const selectedSingle = (): { node: SceneNode; parent: SceneNode | null } | null => {
    const s = useEditor.getState()
    if (s.selectedIds.length !== 1) return null
    const found = findNodeInDoc(s.doc, s.selectedIds[0])
    return found ? { node: found.node, parent: found.parent } : null
  }

  /** 只有不在组里的节点才显示 8 向手柄 / 旋转手柄 */
  const transformTarget = (): SceneNode | null => {
    const single = selectedSingle()
    return single && !single.parent ? single.node : null
  }

  /* ---------- 指针事件 ---------- */
  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!
    if (!editor) return
    hideHelp()
    canvas.setPointerCapture(e.pointerId)
    const s = useEditor.getState()

    if (editing) commitEditing()

    // 空格 / 中键 → 平移
    if (spaceRef.current || e.button === 1) {
      dragRef.current = { mode: 'pan', startScreen: toLocalScreen(e), startPan: { ...s.pan } }
      setCursor('grabbing')
      return
    }
    if (e.button !== 0) return

    const sp = toLocalScreen(e)
    const vp = getVp()
    const world = toWorld(vp, sp)

    // 1) 手柄（组内元素不给手柄，缩放/旋转请对整组操作）
    const node = transformTarget()
    if (node && !node.locked) {
      const handles = handlePoints(node, vp)
      const hit = handles.find((hp) => Math.hypot(hp.screen.x - sp.x, hp.screen.y - sp.y) <= 8)
      if (hit) {
        if (hit.id === 'rotate') {
          const center = nodeCenter(node)
          dragRef.current = {
            mode: 'rotate',
            id: node.id,
            center,
            startAngle: Math.atan2(world.y - center.y, world.x - center.x),
            startRotation: node.rotation,
            started: false,
          }
        } else {
          const anchorLocal = anchorForHandle(hit.id, node)
          dragRef.current = {
            mode: 'resize',
            id: node.id,
            handle: hit.id,
            snap: structuredClone(node),
            anchorWorld: localToWorld(node, anchorLocal),
            started: false,
          }
        }
        return
      }
    }

    // 2) 命中节点
    const hit = hitTest(s.doc, world, { slop: 4 })
    if (hit) {
      const deepId = hit.path[hit.path.length - 1]
      const topId = hit.path[0]
      // 命中链里已经有选中项（例如进入组后选中的子元素）→ 保持选择，直接拖它
      const picked = [...hit.path].reverse().find((id) => s.selectedIds.includes(id))
      let ids = s.selectedIds
      if (e.shiftKey) {
        const targetId = e.altKey ? deepId : topId
        const set = new Set(ids)
        if (set.has(targetId)) set.delete(targetId)
        else set.add(targetId)
        ids = Array.from(set)
        s.select(ids)
      } else if (!picked) {
        ids = [e.altKey ? deepId : topId]
        s.select(ids)
      }

      const originals = new Map<string, { x: number; y: number; rot: number }>()
      const st = useEditor.getState()
      let nested = false
      for (const id of ids) {
        const entry = collectSelected(st.doc, [id])[0]
        if (!entry) continue
        const rot = entry.parents.reduce((a, p) => a + p.rotation, 0)
        originals.set(id, { x: entry.node.x, y: entry.node.y, rot })
        if (entry.parents.length) nested = true
      }
      dragRef.current = { mode: 'move', ids, start: world, originals, moved: false, nested }
      setCursor('move')
      return
    }

    // 3) 框选
    if (!e.shiftKey) s.clearSelection()
    dragRef.current = { mode: 'marquee', start: world, additive: e.shiftKey }
    marqueeRef.current = { x: world.x, y: world.y, w: 0, h: 0 }
  }

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!editor) return
    const sp = toLocalScreen(e)
    const vp = getVp()
    const world = toWorld(vp, sp)
    const drag = dragRef.current
    const s = useEditor.getState()

    if (!drag) {
      // hover 高亮 + 光标
      pointerRef.current = { x: e.clientX, y: e.clientY }
      pointerInsideRef.current = true
      const hit = hitTest(s.doc, world, { slop: 4 })
      const id = hit ? (e.altKey ? hit.path[hit.path.length - 1] : hit.path[0]) : null
      if (s.hoverId !== id) s.setHover(id)

      const node = transformTarget()
      let cur = 'default'
      if (node && !node.locked) {
        const hp = handlePoints(node, vp).find((p) => Math.hypot(p.screen.x - sp.x, p.screen.y - sp.y) <= 8)
        if (hp) cur = hp.cursor
      }
      if (cur === 'default' && id) cur = 'move'
      setCursor(spaceRef.current ? 'grab' : cur)
      return
    }

    if (drag.mode === 'pan') {
      s.setPan({
        x: drag.startPan.x + (sp.x - drag.startScreen.x),
        y: drag.startPan.y + (sp.y - drag.startScreen.y),
      })
      return
    }

    if (drag.mode === 'move') {
      const dx = world.x - drag.start.x
      const dy = world.y - drag.start.y
      if (!drag.moved && Math.hypot(dx, dy) * vp.scale < 2.5) return
      if (!drag.moved) {
        drag.moved = true
        // 首次真正移动才记录历史
        s.beginGesture()
      }
      let snapDx = 0
      let snapDy = 0
      if (snapEnabled && !drag.nested) {
        const rects: { x: number; y: number; w: number; h: number }[] = []
        const movingIds = new Set(drag.ids)
        for (const layer of s.doc.layers) {
          if (!layer.visible) continue
          for (const n of layer.nodes) {
            if (movingIds.has(n.id)) continue
            rects.push(nodeAABB(n))
          }
        }
        const movingAABB = unionOf(drag.originals, s.doc, drag.ids, dx, dy)
        if (movingAABB) {
          const snap = computeSnap(
            movingAABB,
            { rects, artboard: { x: 0, y: 0, w: s.doc.width, h: s.doc.height } },
            6 / vp.scale,
            { grid: gridSnap, gridSize: s.doc.gridSize }
          )
          snapDx = snap.dx
          snapDy = snap.dy
          guidesRef.current = snap.guides
        }
      } else {
        guidesRef.current = []
      }
      const ids = drag.ids
      const originals = drag.originals
      const tx = dx + snapDx
      const ty = dy + snapDy
      useEditor.getState().updateNodes(
        ids,
        (n) => {
          const o = originals.get(n.id)
          if (!o) return
          // 组内元素：世界位移要反向旋转到所属组的坐标系
          let lx = tx
          let ly = ty
          if (o.rot) {
            const rad = (-o.rot * Math.PI) / 180
            const cos = Math.cos(rad)
            const sin = Math.sin(rad)
            lx = tx * cos - ty * sin
            ly = tx * sin + ty * cos
          }
          n.x = Math.round(o.x + lx)
          n.y = Math.round(o.y + ly)
        },
        { history: false }
      )
      return
    }

    if (drag.mode === 'resize') {
      if (!drag.started) {
        drag.started = true
        s.beginGesture()
      }
      const snap = drag.snap
      const l = worldToLocal(snap, world)
      let nw = snap.w
      let nh = snap.h
      const hd = drag.handle
      if (hd.includes('e')) nw = l.x
      if (hd.includes('w')) nw = snap.w - l.x
      if (hd.includes('s')) nh = l.y
      if (hd.includes('n')) nh = snap.h - l.y
      nw = Math.max(8, nw)
      nh = Math.max(8, nh)
      if (e.shiftKey && hd.length === 2 && snap.w > 0 && snap.h > 0) {
        const ratio = snap.w / snap.h
        if (nw / snap.w > nh / snap.h) nh = nw / ratio
        else nw = nh * ratio
      }
      const anchorX = hd.includes('w') ? nw : hd.includes('e') ? 0 : nw / 2
      const anchorY = hd.includes('n') ? nh : hd.includes('s') ? 0 : nh / 2
      const rad = snap.rotation * DEG
      const vx = anchorX - nw / 2
      const vy = anchorY - nh / 2
      const rx = vx * Math.cos(rad) - vy * Math.sin(rad)
      const ry = vx * Math.sin(rad) + vy * Math.cos(rad)
      const cx = drag.anchorWorld.x - rx
      const cy = drag.anchorWorld.y - ry
      useEditor.getState().setBox(
        drag.id,
        {
          x: Math.round(cx - nw / 2),
          y: Math.round(cy - nh / 2),
          w: Math.round(nw),
          h: Math.round(nh),
        },
        { history: false }
      )
      return
    }

    if (drag.mode === 'rotate') {
      if (!drag.started) {
        drag.started = true
        s.beginGesture()
      }
      const angle = Math.atan2(world.y - drag.center.y, world.x - drag.center.x)
      let deg = drag.startRotation + ((angle - drag.startAngle) * 180) / Math.PI
      if (e.shiftKey) deg = Math.round(deg / 15) * 15
      useEditor.getState().updateNodes([drag.id], (n) => {
        n.rotation = normalizeAngle(round(deg, 1))
      }, { history: false })
      return
    }

    if (drag.mode === 'marquee') {
      const x = Math.min(drag.start.x, world.x)
      const y = Math.min(drag.start.y, world.y)
      const w = Math.abs(world.x - drag.start.x)
      const h = Math.abs(world.y - drag.start.y)
      marqueeRef.current = { x, y, w, h }
    }
  }

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current
    dragRef.current = null
    guidesRef.current = []
    if (!editor || !drag) return
    const s = useEditor.getState()

    // 组内元素挪动后，让所属组（以及更外层的组）重新包住内容
    if (drag.mode === 'move' && drag.nested && drag.moved) {
      const groups = new Set<string>()
      for (const id of drag.ids) {
        const entry = collectSelected(s.doc, [id])[0]
        for (const p of entry?.parents ?? []) groups.add(p.id)
      }
      for (const gid of groups) useEditor.getState().fitGroupToChildren(gid)
    }

    if (drag.mode === 'marquee') {
      const rect = marqueeRef.current
      marqueeRef.current = null
      if (rect && (rect.w > 2 || rect.h > 2)) {
        const ids: string[] = []
        for (const layer of s.doc.layers) {
          if (!layer.visible || layer.locked) continue
          for (const n of layer.nodes) {
            if (!n.visible || n.locked) continue
            const a = nodeAABB(n)
            if (a.x + a.w < rect.x || rect.x + rect.w < a.x || a.y + a.h < rect.y || rect.y + rect.h < a.y) continue
            ids.push(n.id)
          }
        }
        s.select(ids, drag.additive ? 'add' : 'replace')
      }
    }

    // 移动 / 缩放 / 旋转在首次真正拖动时已压入历史,这里无需再处理

    setCursor('default')
  }

  /* ---------- 滚轮 ---------- */
  const onWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!editor) return
    e.preventDefault()
    const s = useEditor.getState()
    const sp = toLocalScreen(e as any)
    if (e.ctrlKey || e.metaKey) {
      const factor = Math.exp(-e.deltaY * 0.0015)
      s.setZoom(s.zoom * factor, sp)
    } else if (e.shiftKey) {
      s.setPan({ x: s.pan.x - e.deltaY, y: s.pan.y })
    } else {
      s.setPan({ x: s.pan.x - e.deltaX, y: s.pan.y - e.deltaY })
    }
  }

  /* ---------- 双击编辑文本 ---------- */
  const onDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!editor) return
    const sp = toLocalScreen(e as any)
    const s = useEditor.getState()
    const world = toWorld(getVp(), sp)
    const hit = hitTest(s.doc, world, { slop: 4 })
    if (!hit) return
    const id = hit.path[hit.path.length - 1]
    const found = findNodeInDoc(s.doc, id)
    if (!found) return
    const node = found.node
    if (node.kind !== 'text') {
      // 双击进入组：选中光标下最深的那个元素；顶层元素就是它自己
      s.select([id])
      return
    }
    const vp = getVp()
    const a = nodeAABB(node)
    const tl = toScreen(vp, { x: a.x, y: a.y })
    setEditing({
      id: node.id,
      rect: { x: tl.x, y: tl.y, w: a.w * vp.scale, h: a.h * vp.scale },
      value: String(node.props?.text ?? ''),
    })
  }

  const commitEditing = () => {
    const current = editingRef.current
    if (!current) return
    useEditor.getState().updateProps(current.id, { text: current.value })
    setEditing(null)
    editingRef.current = null
  }

  /* ---------- 单选中节点的样式(用于文本编辑器) ---------- */
  const editingNode = useMemo(() => {
    if (!editing) return null
    const s = useEditor.getState()
    return findNodeInDoc(s.doc, editing.id)?.node ?? null
  }, [editing])

  return (
    <div className="stage-wrap" ref={wrapRef} style={{ cursor }}>
      <canvas
        ref={canvasRef}
        className="stage-canvas"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={() => {
          if (!editor) return
          pointerRef.current = null
          pointerInsideRef.current = false
          hideHelp()
          useEditor.getState().setHover(null)
        }}
        onWheel={onWheel}
        onDoubleClick={onDoubleClick}
        onContextMenu={(e) => {
          if (editor) e.preventDefault()
        }}
      />

      {animItems.length > 0 && (
        <div className="stage-anim" aria-hidden="true">
          {animItems.map((it) => (
            <img
              key={it.id}
              src={it.src}
              alt=""
              draggable={false}
              style={{
                position: 'absolute',
                left: it.left,
                top: it.top,
                width: it.w,
                height: it.h,
                opacity: it.opacity,
                objectFit: 'contain',
                transform: it.rotation ? `rotate(${it.rotation}deg)` : undefined,
                transformOrigin: '50% 50%',
                display: 'block',
                pointerEvents: 'none',
              }}
            />
          ))}
        </div>
      )}

      {editing && (
        <textarea
          className="text-editor"
          autoFocus
          value={editing.value}
          style={{
            left: editing.rect.x + (showRulers ? 0 : 0),
            top: editing.rect.y,
            width: Math.max(80, editing.rect.w),
            height: Math.max(28, editing.rect.h),
            fontSize: Math.max(10, (editingNode?.props?.fontSize ?? 22) * useEditor.getState().zoom),
            textAlign: (editingNode?.props?.align as any) ?? 'left',
          }}
          onChange={(ev) => {
            const next = { ...editing, value: ev.target.value }
            editingRef.current = next
            setEditing(next)
          }}
          onBlur={commitEditing}
          onKeyDown={(ev) => {
            if (ev.key === 'Escape') {
              setEditing(null)
              return
            }
            if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)) {
              ev.preventDefault()
              commitEditing()
            }
            ev.stopPropagation()
          }}
        />
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el) return false
  const tag = el.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable
}

function anchorForHandle(handle: string, node: SceneNode): Vec {
  const midX = node.w / 2
  const midY = node.h / 2
  switch (handle) {
    case 'se':
      return { x: 0, y: 0 }
    case 'sw':
      return { x: node.w, y: 0 }
    case 'ne':
      return { x: 0, y: node.h }
    case 'nw':
      return { x: node.w, y: node.h }
    case 'e':
      return { x: 0, y: midY }
    case 'w':
      return { x: node.w, y: midY }
    case 's':
      return { x: midX, y: 0 }
    case 'n':
      return { x: midX, y: node.h }
    default:
      return { x: 0, y: 0 }
  }
}

function unionOf(
  originals: Map<string, { x: number; y: number }>,
  doc: any,
  ids: string[],
  dx: number,
  dy: number
) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const id of ids) {
    const o = originals.get(id)
    if (!o) continue
    const layer = doc.layers.find((l: any) => l.nodes.some((n: any) => n.id === id))
    const node = layer?.nodes.find((n: any) => n.id === id)
    if (!node) continue
    minX = Math.min(minX, o.x + dx)
    minY = Math.min(minY, o.y + dy)
    maxX = Math.max(maxX, o.x + dx + node.w)
    maxY = Math.max(maxY, o.y + dy + node.h)
  }
  if (minX === Infinity) return null
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
}
