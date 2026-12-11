/** 极简路由: #/ 、#/editor/:id 、#/view/:id ，以及发布用的 /p/:id（真实路径，便于直接分享） */
import { useEffect, useState } from 'react'

export type Route =
  | { name: 'list' }
  | { name: 'market' }
  | { name: 'editor'; id: string }
  | { name: 'view'; id: string }
  | { name: 'publish'; id: string }

/** 发布地址是真实路径（/p/<id>），不是 hash */
function parsePath(): Route | null {
  const m = /^\/p\/([A-Za-z0-9_-]+)\/?$/.exec(location.pathname)
  return m ? { name: 'publish', id: m[1] } : null
}

function parse(hash: string): Route {
  const clean = (hash || '').replace(/^#/, '').replace(/^\/+/, '')
  const parts = clean.split('/').filter(Boolean)
  if (parts[0] === 'market') return { name: 'market' }
  if (parts[0] === 'editor' && parts[1]) return { name: 'editor', id: parts[1] }
  if (parts[0] === 'view' && parts[1]) return { name: 'view', id: parts[1] }
  if (parts[0] === 'p' && parts[1]) return { name: 'publish', id: parts[1] }
  return { name: 'list' }
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parsePath() ?? parse(location.hash))
  useEffect(() => {
    const onChange = () => setRoute(parsePath() ?? parse(location.hash))
    window.addEventListener('hashchange', onChange)
    window.addEventListener('popstate', onChange)
    return () => {
      window.removeEventListener('hashchange', onChange)
      window.removeEventListener('popstate', onChange)
    }
  }, [])
  return route
}

export function navigate(path: string): void {
  location.hash = path
}

export function goList(): void {
  location.hash = '/'
}

export function goEditor(id: string): void {
  location.hash = `/editor/${id}`
}

export function goMarket(): void {
  location.hash = '/market'
}

export function goView(id: string): void {
  location.hash = `/view/${id}`
}

/** 发布地址：真实路径，打开即是纯预览页（无任何按钮） */
export function publishUrl(id: string): string {
  return `${location.origin}/p/${id}`
}

export function goPublish(id: string): void {
  location.assign(publishUrl(id))
}
