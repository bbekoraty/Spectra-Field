/*
 * Offline basemap. Every tile, glyph and sprite the map asks for goes through the `offline://` protocol: kept in the
 * Cache Storage of the app the first time it is fetched and answered from there afterwards, so places opened (or saved
 * with "Save for offline") show without signal. Open vector tiles (OpenFreeMap) — DJI remotes have no Google services.
 */
import maplibregl, { type StyleSpecification } from 'maplibre-gl'
import { env } from './env'

const CACHE = 'field-map-v1'
const P = 'offline://'
let registered = false

async function fromCache(url: string): Promise<Response> {
  const cache = await caches.open(CACHE)
  const hit = await cache.match(url)
  if (hit) return hit
  const res = await fetch(url)
  if (res.ok) await cache.put(url, res.clone())
  return res
}

export function registerOffline() {
  if (registered) return
  registered = true
  maplibregl.addProtocol('offline', async (params) => {
    const res = await fromCache(params.url.slice(P.length))
    if (res.status === 204 || res.status === 404) return { data: new ArrayBuffer(0) }   // an empty tile, not an error
    if (!res.ok) throw new Error(`map ${res.status}`)
    if (params.type === 'json') return { data: await res.json() }
    if (params.type === 'string') return { data: await res.text() }
    return { data: await res.arrayBuffer() }
  })
}

/** The basemap style with every source, glyph and sprite address sent through the offline cache. */
export async function offlineStyle(): Promise<StyleSpecification> {
  const style = (await (await fromCache(env.basemap)).json()) as StyleSpecification
  for (const src of Object.values(style.sources) as Array<Record<string, unknown>>) {
    if (typeof src.url === 'string' && (src.type === 'vector' || src.type === 'raster')) {
      const tj = (await (await fromCache(src.url)).json()) as { tiles?: string[]; minzoom?: number; maxzoom?: number; attribution?: string; bounds?: number[] }
      delete src.url
      src.tiles = tj.tiles ?? []
      if (tj.minzoom != null) src.minzoom = tj.minzoom
      if (tj.maxzoom != null) src.maxzoom = tj.maxzoom
      if (tj.attribution && !src.attribution) src.attribution = tj.attribution
    }
    if (Array.isArray(src.tiles)) src.tiles = (src.tiles as string[]).map((t) => (t.startsWith(P) ? t : P + t))
  }
  if (style.glyphs && !style.glyphs.startsWith(P)) style.glyphs = P + style.glyphs
  if (typeof style.sprite === 'string' && !style.sprite.startsWith(P)) style.sprite = P + style.sprite
  return style
}

const lon2x = (lon: number, z: number) => Math.floor(((lon + 180) / 360) * 2 ** z)
const lat2y = (lat: number, z: number) => {
  const r = (lat * Math.PI) / 180
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z)
}

/**
 * Keeps the map of an area for offline use: tiles of every source from zoom 10 to the source's last zoom (vector tiles
 * stop at 14 and are drawn larger beyond), plus the label glyphs (Latin and Thai). Returns how many files were kept.
 */
export async function saveArea(bbox: [number, number, number, number], onProgress?: (done: number, total: number) => void): Promise<number> {
  const style = await offlineStyle()
  // a margin of about 1 km around the place
  const [w, s, e, n] = [bbox[0] - 0.01, bbox[1] - 0.01, bbox[2] + 0.01, bbox[3] + 0.01]
  const urls = new Set<string>()
  for (const src of Object.values(style.sources) as Array<{ tiles?: string[]; minzoom?: number; maxzoom?: number }>) {
    const tpl = src.tiles?.[0]
    if (!tpl) continue
    const z0 = Math.max(src.minzoom ?? 0, 10), z1 = Math.min(src.maxzoom ?? 14, 16)
    for (let z = z0; z <= z1; z++) {
      for (let x = lon2x(w, z); x <= lon2x(e, z); x++) {
        for (let y = lat2y(n, z); y <= lat2y(s, z); y++) urls.add(tpl.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)))
      }
    }
  }
  if (style.glyphs) {
    const fonts = new Set<string>()
    for (const l of style.layers) {
      const f = (l as { layout?: { 'text-font'?: unknown } }).layout?.['text-font']
      if (Array.isArray(f) && f.every((x) => typeof x === 'string')) fonts.add((f as string[]).join(','))
    }
    for (const font of fonts) for (const range of ['0-255', '256-511', '3584-3839', '8192-8447']) {
      urls.add(style.glyphs.replace('{fontstack}', encodeURIComponent(font)).replace('{range}', range))
    }
  }
  if (typeof style.sprite === 'string') for (const suffix of ['.json', '.png', '@2x.json', '@2x.png']) urls.add(style.sprite + suffix)
  const list = [...urls].slice(0, 3000).map((u) => (u.startsWith(P) ? u.slice(P.length) : u))
  let done = 0
  const queue = [...list]
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let u = queue.shift(); u; u = queue.shift()) {
      try { await fromCache(u) } catch { /* one tile missing is not a reason to stop */ }
      onProgress?.(++done, list.length)
    }
  }))
  return list.length
}
