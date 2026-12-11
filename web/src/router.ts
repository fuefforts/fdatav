/** 极简 hash 路由: #/ 、#/editor/:id 、#/view/:id */
import { useEffect, useState } from 'react'

export type Route = { name: 'list' } | { name: 'editor'; id: string } | { name: 'view'; id: string }

function parse(hash: string): Route {
  const clean = (hash || '').replace(/^#/, '').replace(/^\/+/, '')
  const parts = clean.split('/').filter(Boolean)
  if (parts[0] === 'editor' && parts[1]) return { name: 'editor', id: parts[1] }
  if (parts[0] === 'view' && parts[1]) return { name: 'view', id: parts[1] }
  return { name: 'list' }
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parse(location.hash))
  useEffect(() => {
    const onChange = () => setRoute(parse(location.hash))
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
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

export function goView(id: string): void {
  location.hash = `/view/${id}`
}
