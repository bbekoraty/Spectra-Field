/*
 * Files the team carries on the device, with a name of their own: documents (permits, insurance, a letter for the
 * gate) and flight routes. Kept only on this device — the list in localStorage, the files in IndexedDB — so they open
 * without signal and without signing in.
 */
import { del, get, set } from 'idb-keyval'
import { useSyncExternalStore } from 'react'
import { Capacitor } from '@capacitor/core'
import { readJson, uuid, writeJson } from './store'
import type { LonLat } from './geo'

export interface DocItem { id: string; name: string; pages: number; addedAt: string; size: number }
export interface RouteItem { id: string; name: string; file: string; ext: string; addedAt: string; size: number; count: number; lengthM: number; dji: boolean; points: LonLat[]; area: LonLat[] | null }

function list<T extends { id: string }>(key: string) {
  let items: T[] = readJson<T[]>(key)?.data ?? []
  const subs = new Set<() => void>()
  const put = (next: T[]) => { items = next; writeJson(key, items); subs.forEach((f) => f()) }
  return {
    use: () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => items),
    now: () => items,
    add: (x: T) => put([x, ...items]),
    patch: (id: string, p: Partial<T>) => put(items.map((x) => (x.id === id ? { ...x, ...p } : x))),
    remove: (id: string) => put(items.filter((x) => x.id !== id)),
  }
}
export const docs = list<DocItem>('docs')
export const routes = list<RouteItem>('routes')

// ---- documents: every page is kept as a picture, so opening one needs nothing but the device ----------------------
async function toJpeg(src: CanvasImageSource, w: number, h: number, max: number): Promise<Blob> {
  const k = Math.min(1, max / Math.max(w, h))
  const c = document.createElement('canvas')
  c.width = Math.round(w * k); c.height = Math.round(h * k)
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height)
  g.drawImage(src, 0, 0, c.width, c.height)
  return new Promise<Blob>((ok, bad) => c.toBlob((b) => (b ? ok(b) : bad(new Error('page'))), 'image/jpeg', 0.82))
}
async function pdfPages(file: Blob, onPage?: (done: number, total: number) => void): Promise<Blob[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  const out: Blob[] = []
  const n = Math.min(pdf.numPages, 30)
  for (let i = 1; i <= n; i++) {
    const page = await pdf.getPage(i)
    const v1 = page.getViewport({ scale: 1 })
    const viewport = page.getViewport({ scale: Math.min(3, 1700 / v1.width) })
    const c = document.createElement('canvas')
    c.width = Math.round(viewport.width); c.height = Math.round(viewport.height)
    await page.render({ canvas: c, canvasContext: c.getContext('2d')!, viewport }).promise
    out.push(await toJpeg(c, c.width, c.height, 2400))
    onPage?.(i, n)
  }
  return out
}
export async function addDoc(file: File, name: string, onPage?: (done: number, total: number) => void): Promise<void> {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
  let pages: Blob[]
  if (isPdf) pages = await pdfPages(file, onPage)
  else { const bmp = await createImageBitmap(file); pages = [await toJpeg(bmp, bmp.width, bmp.height, 2400)]; bmp.close() }
  if (!pages.length) throw new Error('empty')
  const id = uuid()
  for (let i = 0; i < pages.length; i++) await set(`doc:${id}/${i}`, pages[i])
  docs.add({ id, name: name.trim() || file.name, pages: pages.length, addedAt: new Date().toISOString(), size: pages.reduce((s, p) => s + p.size, 0) })
}
export const docPage = (id: string, i: number) => get<Blob>(`doc:${id}/${i}`)
export async function removeDoc(d: DocItem) { for (let i = 0; i < d.pages; i++) await del(`doc:${d.id}/${i}`); docs.remove(d.id) }

// ---- flight routes: the file is kept as it came, and goes out under the name given here ---------------------------
export async function addRoute(file: File, name: string): Promise<void> {
  const { readRoute } = await import('./kml')
  const shape = await readRoute(file, file.name)
  const id = uuid()
  await set(`route:${id}`, file.slice(0, file.size, 'application/octet-stream'))
  // a long route is thinned for the drawing; the file keeps every point
  const step = Math.ceil(shape.points.length / 400)
  routes.add({
    id, name: name.trim() || file.name.replace(/\.[^.]+$/, ''), file: file.name, ext: (file.name.match(/\.([a-z0-9]+)$/i)?.[1] ?? 'kmz').toLowerCase(),
    addedAt: new Date().toISOString(), size: file.size, count: shape.points.length, lengthM: shape.lengthM, dji: shape.dji,
    points: shape.points.filter((_, i) => i % step === 0 || i === shape.points.length - 1), area: shape.area && shape.area.length <= 400 ? shape.area : null,
  })
}
export const routeFile = (id: string) => get<Blob>(`route:${id}`)
export async function removeRoute(r: RouteItem) { await del(`route:${r.id}`); routes.remove(r.id) }

/** a name that is safe as a file name on Android and Windows */
export const fileName = (name: string, ext: string) => `${name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'route'}.${ext}`

const base64 = (b: Blob) => new Promise<string>((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] ?? ''); r.onerror = () => bad(r.error); r.readAsDataURL(b) })
export const EXPORT_DIR = 'SPECTRA Field'
/**
 * Puts a file where other apps can pick it up. In the Android app: Documents/SPECTRA Field/ on the device's storage
 * (DJI Pilot 2 imports a route from a folder). In a browser: an ordinary download. Returns where it went.
 */
export async function saveToDevice(name: string, blob: Blob): Promise<string> {
  if (Capacitor.isNativePlatform()) {
    const { Filesystem, Directory } = await import('@capacitor/filesystem')
    await Filesystem.writeFile({ path: `${EXPORT_DIR}/${name}`, data: await base64(blob), directory: Directory.Documents, recursive: true })
    return `Documents/${EXPORT_DIR}/${name}`
  }
  const url = URL.createObjectURL(blob)
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
  return name
}
