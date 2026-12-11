import type { DataFrame, ScreenDoc } from '../types'
import { ImageStore, type RenderEnv } from '../engine/env'
import { renderStage } from '../engine/render'

/** 用同一套 Canvas 引擎离屏渲染一张缩略图,用于大屏列表卡片 */
export function makeThumbnail(doc: ScreenDoc, frames: Record<string, DataFrame>, width = 480): string | null {
  try {
    const scale = width / doc.width
    const height = Math.round(doc.height * scale)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    const env: RenderEnv = {
      now: Date.now(),
      t: 4000,
      data: frames,
      theme: doc.theme,
      editor: false,
      scale,
      image: new ImageStore(),
      hoverId: null,
      selectedIds: new Set(),
      // 入场动画直接视为已完成
      ageOf: () => 999999,
    }
    renderStage(ctx, doc, { scale, tx: 0, ty: 0 }, env, {
      size: { width, height },
      overlay: { selectedIds: [], hoverId: null, guides: [], marquee: null },
      showGrid: false,
      showRulers: false,
    })
    return canvas.toDataURL('image/jpeg', 0.72)
  } catch (err) {
    console.warn('缩略图生成失败', err)
    return null
  }
}
