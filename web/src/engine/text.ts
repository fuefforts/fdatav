/** 文本排版工具:测量、换行、截断、对齐绘制 */

export const FONT_STACK =
  '"HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", "Noto Sans SC", "Helvetica Neue", system-ui, sans-serif'

export const NUMBER_STACK =
  '"DIN Alternate", "Oswald", "Bahnschrift", "HarmonyOS Sans SC", "PingFang SC", "Helvetica Neue", system-ui, sans-serif'

export const MONO_STACK = '"SF Mono", "JetBrains Mono", "Menlo", ui-monospace, monospace'

export interface TextStyle {
  size: number
  weight?: number | string
  family?: string
  color?: string
  align?: 'left' | 'center' | 'right'
  valign?: 'top' | 'middle' | 'bottom'
  lineHeight?: number
  maxLines?: number
  letterSpacing?: number
  /** 是否使用数字字体 */
  numeric?: boolean
  /** 斜体 */
  italic?: boolean
}

/** 模板里写的是自定义字体（斗鱼追光体/ALIBABA Bold…），没装就按名字挑一个合适的系统字体兜底 */
export function resolveFamily(family?: string, weight?: number | string): string {
  const fam = String(family || '').trim()
  if (!fam) return ''
  const serif = /宋|song|ming|serif|楷|kai/i.test(fam)
  const fallback = serif
    ? '"Songti SC", "SimSun", "Source Han Serif SC", serif'
    : '"PingFang SC", "Microsoft YaHei", "Hiragino Sans GB", "Noto Sans SC", sans-serif'
  // 名字里带 Bold/粗/Heavy 的，兜底时也给个粗体
  const boldish = /bold|heavy|black|粗|标题/i.test(fam) && Number(weight || 0) < 600
  return `${boldish ? '700 ' : ''}"${fam}", ${fallback}`
}

export function fontString(t: {
  size: number
  weight?: number | string
  family?: string
  numeric?: boolean
  italic?: boolean
}): string {
  const family = t.family ? resolveFamily(t.family, t.weight) : t.numeric ? NUMBER_STACK : FONT_STACK
  const m = /^(\d{3})\s/.exec(family)
  const weight = m ? m[1] : (t.weight ?? 400)
  const fam = m ? family.slice(4) : family
  return `${t.italic ? 'italic ' : ''}${weight} ${t.size}px ${fam}`
}

export function measureWidth(ctx: CanvasRenderingContext2D, text: string, font: string, letterSpacing = 0): number {
  ctx.save()
  ctx.font = font
  ;(ctx as any).letterSpacing = `${letterSpacing}px`
  const w = ctx.measureText(text).width
  ctx.restore()
  return w
}

/** 中英混排切词:中文按字,英文按词 */
function tokenize(text: string): string[] {
  const tokens: string[] = []
  let buf = ''
  const isCJK = (ch: string) => /[\u3000-\u303f\u3400-\u4dbf\u4e00-\u9fff\uff00-\uffef]/.test(ch)
  for (const ch of text) {
    if (ch === '\n') {
      if (buf) tokens.push(buf)
      tokens.push('\n')
      buf = ''
      continue
    }
    if (isCJK(ch) || ch === ' ') {
      if (buf) tokens.push(buf)
      tokens.push(ch)
      buf = ''
    } else {
      buf += ch
    }
  }
  if (buf) tokens.push(buf)
  return tokens
}

export function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  font: string,
  letterSpacing = 0
): string[] {
  if (maxWidth <= 0) return [text]
  const lines: string[] = []
  for (const paragraph of String(text ?? '').split('\n')) {
    if (paragraph === '') {
      lines.push('')
      continue
    }
    const tokens = tokenize(paragraph)
    let line = ''
    for (const tk of tokens) {
      const candidate = line + tk
      if (measureWidth(ctx, candidate, font, letterSpacing) <= maxWidth || line === '') {
        line = candidate
      } else {
        lines.push(line.replace(/\s+$/, ''))
        line = tk === ' ' ? '' : tk
      }
    }
    if (line) lines.push(line.replace(/\s+$/, ''))
  }
  return lines.length ? lines : ['']
}

export function truncate(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  font: string,
  ellipsis = '…'
): string {
  const str = String(text ?? '')
  if (measureWidth(ctx, str, font) <= maxWidth) return str
  let lo = 0
  let hi = str.length
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (measureWidth(ctx, str.slice(0, mid) + ellipsis, font) <= maxWidth) lo = mid
    else hi = mid - 1
  }
  return str.slice(0, Math.max(lo, 0)) + ellipsis
}

/**
 * 在给定矩形内绘制多行文本,返回实际占用的高度。
 */
export function drawText(
  ctx: CanvasRenderingContext2D,
  text: string,
  box: { x: number; y: number; w: number; h: number },
  style: TextStyle
): number {
  const size = Math.max(style.size, 1)
  const font = fontString({ size, weight: style.weight, family: style.family, numeric: style.numeric })
  const lineHeight = style.lineHeight || Math.round(size * 1.4)
  const color = style.color || '#ffffff'
  const align = style.align || 'left'
  const valign = style.valign || 'middle'

  ctx.save()
  ctx.font = font
  ;(ctx as any).letterSpacing = `${style.letterSpacing || 0}px`
  ctx.textBaseline = 'middle'
  ctx.textAlign = align
  ctx.fillStyle = color

  let lines = wrapText(ctx, text, box.w, font, style.letterSpacing || 0)
  if (style.maxLines && lines.length > style.maxLines) lines = lines.slice(0, style.maxLines)

  const total = lines.length * lineHeight
  let y: number
  if (valign === 'top') y = box.y + lineHeight / 2
  else if (valign === 'bottom') y = box.y + box.h - total + lineHeight / 2
  else y = box.y + (box.h - total) / 2 + lineHeight / 2

  const x = align === 'center' ? box.x + box.w / 2 : align === 'right' ? box.x + box.w : box.x
  for (const line of lines) {
    ctx.fillText(line, x, y)
    y += lineHeight
  }
  ctx.restore()
  return total
}

/** 单行文本,自动根据宽度收缩字号 */
export function drawFittedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  box: { x: number; y: number; w: number; h: number },
  style: TextStyle
): void {
  let size = style.size
  const minSize = Math.max(8, Math.min(size, style.size * 0.5))
  while (size > minSize) {
    const font = fontString({ size, weight: style.weight, family: style.family, numeric: style.numeric })
    if (measureWidth(ctx, String(text), font) <= box.w) break
    size -= 1
  }
  drawText(ctx, String(text), box, { ...style, size, maxLines: 1 })
}

/** 数字千分位 */
export function formatNumber(v: any, decimals = 0): string {
  const n = Number(v)
  if (!Number.isFinite(n)) return String(v ?? '-')
  const fixed = n.toFixed(decimals)
  const [int, dec] = fixed.split('.')
  const withSep = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return dec ? `${withSep}.${dec}` : withSep
}

export function formatCompact(v: any, decimals = 1): string {
  const n = Number(v)
  if (!Number.isFinite(n)) return String(v ?? '-')
  const abs = Math.abs(n)
  if (abs >= 1e8) return `${(n / 1e8).toFixed(decimals)}亿`
  if (abs >= 1e4) return `${(n / 1e4).toFixed(decimals)}万`
  return formatNumber(n, 0)
}
