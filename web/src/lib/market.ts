import { api } from '../api'
import type { MarketIcon } from '../types'

/**
 * 素材市场的小工具：SVG 图标转成 data URL 存进本地素材库。
 * 用 <img src> 预览而不是 innerHTML，避免第三方 SVG 里的脚本被执行。
 */

/** 图标大多是黑色描边，深色底上要换成浅色才看得见（只改黑/深灰，保留彩色图标） */
export function recolorSvgForDark(svg: string): string {
  return String(svg || '')
    .replace(/#(?:0{3}|0{6}|1{3}|1{6}|2{3}|2{6}|3{3}|3{6})(?=\b|["'\s;)])/gi, '#dce9f7')
    .replace(/(fill|stroke)=["']black["']/gi, '$1="#dce9f7"')
    .replace(/(fill|stroke)=["']#000000["']/gi, '$1="#dce9f7"')
}

/** 图标预览 / 入库统一走这里：先调色，再转 data URL */
export function iconDataUrl(svg: string): string {
  return svgToDataUrl(recolorSvgForDark(svg))
}

export function svgToDataUrl(svg: string): string {
  const text = String(svg || '').trim()
  if (!text) return ''
  if (text.startsWith('data:')) return text
  const bytes = new TextEncoder().encode(text)
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return `data:image/svg+xml;base64,${btoa(bin)}`
}

/** 图标素材的来源标记，用于重复导入去重 */
export function iconSource(icon: MarketIcon): string {
  return `le5le:icon:${icon.id}`
}

/** 图标入库后的文件名 */
export function iconAssetName(icon: MarketIcon): string {
  return `${(icon.name || icon.id || 'icon').replace(/[\\/:*?"<>|]/g, '_')}.svg`
}

/** 把一个图标落进本地素材库，返回本地地址；重名时用 nameOverride 区分 */
export async function importIconToAssets(icon: MarketIcon, nameOverride?: string): Promise<string> {
  const data = iconDataUrl(icon.svg)
  if (!data) throw new Error('这个图标没有 SVG 内容')
  const res = await api.uploadAsset(nameOverride || iconAssetName(icon), 'image/svg+xml', data, iconSource(icon))
  return res.url
}

/** 图标重名时追加一段 id 后缀 */
export function uniqueIconName(icon: MarketIcon): string {
  const base = iconAssetName(icon).replace(/\.svg$/i, '')
  const suffix = String(icon.id || '').replace(/[^a-z0-9]/gi, '').slice(-5) || 'alt'
  return `${base}-${suffix}.svg`
}

/* ---- 自动导入 ---- */

const AUTO_KEY = 'datav.market.autoImport'

/** 默认开启：打开模板详情 / 翻图标页就自动把素材存进本地库 */
export function loadAutoImport(): boolean {
  try {
    const v = localStorage.getItem(AUTO_KEY)
    return v === null ? true : v === '1'
  } catch {
    return true
  }
}

export function saveAutoImport(on: boolean): void {
  try {
    localStorage.setItem(AUTO_KEY, on ? '1' : '0')
  } catch {
    /* 忽略 */
  }
}

/** 本地素材库索引：来源地址 + 文件名，用来跳过重复下载（兼容没有 source 的老素材） */
export interface AssetIndex {
  sources: Set<string>
  names: Set<string>
}

export async function assetIndex(): Promise<AssetIndex> {
  const empty = { sources: new Set<string>(), names: new Set<string>() }
  try {
    const res = await api.listAssets(3000)
    const sources = new Set<string>()
    const names = new Set<string>()
    for (const it of res.items) {
      if (it.source) sources.add(it.source)
      if (it.name) names.add(it.name.toLowerCase())
    }
    return { sources, names }
  } catch {
    return empty
  }
}

/** 从 URL 猜文件名，用于按名字去重 */
export function fileNameOf(url: string): string {
  try {
    const clean = String(url).split('?')[0]
    const base = decodeURIComponent(clean.split('/').pop() || '')
    return base.toLowerCase()
  } catch {
    return ''
  }
}

export async function assetSourceSet(): Promise<Set<string>> {
  return (await assetIndex()).sources
}

/** 顺序导入，避免一次打太多请求 */
export async function importMany(
  tasks: { url: string; source: string }[],
  onProgress?: (done: number, total: number) => void,
  shouldStop?: () => boolean
): Promise<number> {
  let done = 0
  for (const t of tasks) {
    if (shouldStop?.()) break
    try {
      await api.importAsset(t.url, t.source)
    } catch {
      /* 单张失败不影响其它 */
    }
    done += 1
    onProgress?.(done, tasks.length)
  }
  return done
}

const KEY = 'datav.market.imported'

export function loadImportedMap(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') || {}
  } catch {
    return {}
  }
}

export function saveImportedMap(map: Record<string, boolean>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(map))
  } catch {
    /* 隐私模式写不了就算了 */
  }
}
