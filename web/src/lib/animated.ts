/**
 * 动图检测：canvas 的 drawImage 只能画第一帧，
 * GIF / APNG / 动态 WebP 要在画布上叠一层 <img> 才会动。
 * 这里按文件头嗅探，结果缓存，避免每帧都去读字节。
 */
const cache = new Map<string, boolean>()
const pending = new Set<string>()

export function sniffAnimated(buf: Uint8Array): boolean {
  const head = String.fromCharCode(...buf.subarray(0, 12))
  if (head.startsWith('GIF8')) {
    let gce = 0
    const limit = Math.min(buf.length - 1, 512 * 1024)
    for (let i = 0; i < limit; i++) {
      if (buf[i] === 0x21 && buf[i + 1] === 0xf9) {
        gce += 1
        if (gce > 1) return true
      }
    }
    return false
  }
  const text = String.fromCharCode(...buf.subarray(0, Math.min(buf.length, 4096)))
  if (head.startsWith('\x89PNG')) return text.includes('acTL')
  if (head.startsWith('RIFF') && text.includes('WEBP')) return text.includes('ANIM')
  return false
}

export function hasDetection(src: string): boolean {
  return cache.has(src)
}

export function cachedAnimated(src: string): boolean {
  return cache.get(src) === true
}

export async function detectAnimated(src: string): Promise<boolean> {
  if (!src) return false
  if (cache.has(src)) return cache.get(src)!
  if (pending.has(src)) return false
  pending.add(src)
  try {
    const resp = await fetch(src)
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
    const buf = new Uint8Array(await resp.arrayBuffer())
    cache.set(src, sniffAnimated(buf))
  } catch {
    cache.set(src, false)
  } finally {
    pending.delete(src)
  }
  return cache.get(src)!
}
