/*
 * Reads a flight route file enough to show it: a DJI route (.kmz with wpmz/waylines.wpml and template.kml inside) or
 * a plain .kml. The file itself is kept untouched and exported as it came in; this only looks at the coordinates.
 */
import { unzipSync, strFromU8 } from 'fflate'
import { pathM, type LonLat } from './geo'

export interface RouteShape { points: LonLat[]; area: LonLat[] | null; lengthM: number; dji: boolean }

function coords(xml: string): { points: LonLat[]; rings: LonLat[][] } {
  const doc = new DOMParser().parseFromString(xml, 'text/xml')
  const points: LonLat[] = [], rings: LonLat[][] = []
  for (const el of Array.from(doc.getElementsByTagName('*'))) {
    if (el.localName !== 'coordinates') continue
    const list = (el.textContent ?? '').trim().split(/\s+/).map((s) => s.split(',').map(Number)).filter((c) => c.length >= 2 && c.every(Number.isFinite)).map((c) => [c[0]!, c[1]!] as LonLat)
    const parent = el.parentElement?.localName
    if (parent === 'Point') points.push(...list)
    else if (parent === 'LinearRing') rings.push(list)
    else if (list.length) points.push(...list)
  }
  return { points, rings }
}

export async function readRoute(file: Blob, name: string): Promise<RouteShape> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const zipped = bytes[0] === 0x50 && bytes[1] === 0x4b
  if (!zipped) {
    if (!/\.(kml|wpml|xml)$/i.test(name) && !strFromU8(bytes.slice(0, 200)).includes('<')) throw new Error('not a route file')
    const c = coords(strFromU8(bytes))
    if (!c.points.length && !c.rings.length) throw new Error('no coordinates')
    const points = c.points.length ? c.points : c.rings[0]!
    return { points, area: c.rings[0] ?? null, lengthM: pathM(points), dji: false }
  }
  const files = unzipSync(bytes, { filter: (f) => /\.(kml|wpml)$/i.test(f.name) })
  const names = Object.keys(files)
  if (!names.length) throw new Error('no route inside')
  const way = names.find((n) => /waylines\.wpml$/i.test(n))
  const tpl = names.find((n) => /template\.kml$/i.test(n))
  const flown = way ? coords(strFromU8(files[way]!)) : null
  const plan = coords(strFromU8(files[tpl ?? names[0]!]!))
  const points = flown?.points.length ? flown.points : plan.points.length ? plan.points : plan.rings[0] ?? []
  if (!points.length) throw new Error('no coordinates')
  return { points, area: plan.rings[0] ?? null, lengthM: pathM(points), dji: Boolean(way || tpl) }
}
