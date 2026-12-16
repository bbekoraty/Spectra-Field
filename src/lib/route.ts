import { useSyncExternalStore } from 'react'

/** #/ · #/p/<project> · #/a/<asset>/<tab> · #/t/<tool> · #/login — the remote's back button walks back through these. */
export type Tab = 'brief' | 'flight' | 'checklist' | 'notes' | 'map'
export type Tool = 'sun' | 'measure' | 'frame' | 'flight' | 'routes' | 'docs' | 'roof' | 'facade' | 'check' | 'solar' | 'slope'
const TOOLS: Tool[] = ['sun', 'measure', 'frame', 'flight', 'routes', 'docs', 'roof', 'facade', 'check', 'solar', 'slope']
export type Route = { name: 'projects' } | { name: 'assets'; projectId: string } | { name: 'asset'; assetId: string; tab: Tab } | { name: 'tool'; tool: Tool } | { name: 'login' }
const TABS: Tab[] = ['brief', 'flight', 'checklist', 'notes', 'map']

function parse(h: string): Route {
  const [, a, b, c] = h.replace(/^#/, '').split('/')
  if (a === 'p' && b) return { name: 'assets', projectId: b }
  if (a === 'a' && b) return { name: 'asset', assetId: b, tab: TABS.includes(c as Tab) ? (c as Tab) : 'brief' }
  if (a === 't' && TOOLS.includes(b as Tool)) return { name: 'tool', tool: b as Tool }
  if (a === 'login') return { name: 'login' }
  return { name: 'projects' }
}
let current = parse(location.hash)
const subs = new Set<() => void>()
window.addEventListener('hashchange', () => { current = parse(location.hash); subs.forEach((f) => f()) })
export function useRoute(): Route { return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => current) }
export function go(r: Route, replace = false) {
  const h = r.name === 'projects' ? '#/' : r.name === 'assets' ? `#/p/${r.projectId}` : r.name === 'tool' ? `#/t/${r.tool}` : r.name === 'login' ? '#/login' : `#/a/${r.assetId}/${r.tab}`
  if (replace) { history.replaceState(null, '', h); current = parse(h); subs.forEach((f) => f()) } else location.hash = h
}
export const back = () => history.back()
