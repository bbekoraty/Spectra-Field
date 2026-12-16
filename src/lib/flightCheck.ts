/*
 * After the flight: which photos of a route came back, which are soft or turned, and a route that flies only what
 * needs flying again.
 *
 * The route is read back from its own .kmz (one this app wrote: the roof or the wall route, or a retake of either),
 * so the check needs nothing but the file and the photos. Each photo goes to the point it was taken at: by the file
 * suffix in its name when there is one (R02P015, F2R01P003, …), otherwise by where it was taken (RTK puts it within
 * centimetres; the nearest point is taken only if it is clearly nearer than the next). A point with several photos
 * (the wall's lowest row, photographed looking down) tells them apart by the gimbal pitch.
 *
 * Soft is relative: a photo much less sharp than the others of the same flight (half the median), so no fixed number
 * has to suit every roof. Turned: the lines in the photo more than TILT_MAX off its edges.
 *
 * The retake route keeps the points to fly again and every point the aircraft only passes through (the climbs
 * between roof faces), and drops the rest. Within one face or wall every point lies on the same surface at the same
 * distance, so going straight from one kept point to the next stays at that distance.
 */
import { strFromU8, unzipSync } from 'fflate'
import { LENSES, routeKmz, routeTime, splitRoute, type Lens, type WpPlan, type WpShot, type XY } from './roofRoute'
import { toXY } from './facadeRoute'

export const BLUR_RATIO = 0.5, TILT_MAX = 2, TILT_STRENGTH = 0.15

export interface RoutePoint {
  lat: number; lon: number; height: number; heading: number
  /** the gimbal pitch of each photo at this point, and its file suffix; empty for a point only passed through */
  pitches: number[]; tags: string[]
}
export interface ReadRoute { points: RoutePoint[]; travel: number; lens: Lens; manual: boolean; photos: number }

const num = (s: string, tag: string) => { const m = s.match(new RegExp(`<wpml:${tag}>([^<]*)</wpml:${tag}>`)); return m ? Number(m[1]) : null }
const str = (s: string, tag: string) => s.match(new RegExp(`<wpml:${tag}>([^<]*)</wpml:${tag}>`))?.[1] ?? null

/** a route this app wrote, read back from its .kmz; throws 'not-ours' for any other file */
export function readRouteKmz(bytes: Uint8Array): ReadRoute {
  let files: Record<string, Uint8Array>
  try { files = unzipSync(bytes) } catch { throw new Error('not-ours') }
  const way = files['wpmz/waylines.wpml']
  if (!way) throw new Error('not-ours')
  const x = strFromU8(way)
  const travel = num(x, 'takeOffSecurityHeight')
  const focal = num(x, 'focalLength')
  const ir = (str(x, 'payloadLensIndex') ?? '').includes('ir')
  const lens = LENSES.find((l) => (ir ? l.key === 'ir' : !l.format && l.focal35 === focal))
  if (travel == null || !lens || num(x, 'droneEnumValue') !== 99) throw new Error('not-ours')
  const points: RoutePoint[] = []
  let manual = false
  for (const m of x.matchAll(/<Placemark>([\s\S]*?)<\/Placemark>/g)) {
    const pm = m[1]!
    const c = pm.match(/<coordinates>\s*([-\d.]+),([-\d.]+)/)
    const height = num(pm, 'executeHeight')
    if (!c || height == null) throw new Error('not-ours')
    if (str(pm, 'waypointHeadingMode') === 'manually') manual = true
    const pitches: number[] = [], tags: string[] = []
    let pitch = 0
    for (const a of pm.matchAll(/<wpml:action>([\s\S]*?)<\/wpml:action>/g)) {
      const f = str(a[1]!, 'actionActuatorFunc')
      if (f === 'gimbalRotate') pitch = num(a[1]!, 'gimbalPitchRotateAngle') ?? pitch
      if (f === 'takePhoto') { pitches.push(pitch); tags.push(str(a[1]!, 'fileSuffix') ?? '') }
    }
    points.push({ lon: Number(c[1]), lat: Number(c[2]), height, heading: num(pm, 'waypointHeadingAngle') ?? 0, pitches, tags })
  }
  if (!points.length) throw new Error('not-ours')
  return { points, travel, lens, manual, photos: points.reduce((s, p) => s + p.pitches.length, 0) }
}

export interface FlownPhoto {
  name: string
  lat: number | null; lon: number | null; relAlt: number | null; pitch: number | null
  /** thermal coverage: which way the top of the photo faces, the laser's range, and whether it is the thermal photo */
  heading?: number | null; range?: number | null; thermal?: boolean
  /** sharpness (variance of the Laplacian at the centre), and the turn of the lines in it */
  sharp?: number; angle?: number; strength?: number
}
/** one photo the route asked for */
export interface Slot { point: number; k: number; tag: string; photo: number | null }
export type Verdict = 'ok' | 'missing' | 'soft' | 'turned'
export interface Check { slots: Slot[]; verdicts: Verdict[]; unmatched: number[]; median: number | null }

/** which photo was taken for which point */
export function matchPhotos(r: ReadRoute, photos: FlownPhoto[]): { slots: Slot[]; unmatched: number[] } {
  const slots: Slot[] = []
  r.points.forEach((p, i) => p.tags.forEach((tag, k) => slots.push({ point: i, k, tag, photo: null })))
  const byTag = new Map(slots.filter((s) => s.tag).map((s) => [s.tag, s]))
  const lat0 = r.points[0]!.lat, lon0 = r.points[0]!.lon
  const shooting = r.points.map((p, i) => ({ i, xy: toXY(lat0, lon0, p.lat, p.lon), z: p.height })).filter(({ i }) => r.points[i]!.pitches.length)
  // how near a photo must be: under half the gap between neighbouring points, and never more than 1.5 m
  const gap = (a: number) => Math.min(...shooting.filter((b) => b.i !== a).map((b) => { const p = shooting.find((s) => s.i === a)!; return Math.hypot(b.xy[0] - p.xy[0], b.xy[1] - p.xy[1], b.z - p.z) }))
  const dist = (s: typeof shooting[number], xy: XY, z: number) => Math.hypot(s.xy[0] - xy[0], s.xy[1] - xy[1], s.z - z)
  const take = (slot: Slot, n: number, d: number, best: Map<Slot, number>) => {
    if (slot.photo == null || d < (best.get(slot) ?? Infinity)) { slot.photo = n; best.set(slot, d) }
  }
  const best = new Map<Slot, number>()
  const unmatched: number[] = []
  photos.forEach((ph, n) => {
    const suffix = ph.name.match(/_((?:F\d)?R\d{2}P\d{3}[a-z]?)(?=[._]|$)/i)?.[1]?.toUpperCase().replace(/([A-Z])$/, (c) => c.toLowerCase())
    const named = suffix ? byTag.get(suffix) ?? byTag.get(suffix.replace(/[a-z]$/, '')) : undefined
    if (named) { take(named, n, 0, best); return }
    if (ph.lat == null || ph.lon == null || ph.relAlt == null || !shooting.length) { unmatched.push(n); return }
    const xy = toXY(lat0, lon0, ph.lat, ph.lon)
    const sorted = shooting.map((s) => ({ s, d: dist(s, xy, ph.relAlt!) })).sort((a, b) => a.d - b.d)
    const near = sorted[0]!, next = sorted[1]
    const tol = Math.min(1.5, shooting.length > 1 ? gap(near.s.i) / 2 : 1.5)
    if (near.d > tol || (next && next.d - near.d < 0.2 * tol)) { unmatched.push(n); return }
    const mine = slots.filter((s) => s.point === near.s.i)
    const slot = mine.length === 1 || ph.pitch == null ? mine[0]! : mine.reduce((a, b) => (Math.abs(r.points[b.point]!.pitches[b.k]! - ph.pitch!) < Math.abs(r.points[a.point]!.pitches[a.k]! - ph.pitch!) ? b : a))
    take(slot, n, near.d, best)
  })
  return { slots, unmatched }
}

export function judge(r: ReadRoute, photos: FlownPhoto[]): Check {
  const { slots, unmatched } = matchPhotos(r, photos)
  const sharp = slots.map((s) => (s.photo == null ? undefined : photos[s.photo]!.sharp)).filter((x): x is number => x != null).sort((a, b) => a - b)
  const median = sharp.length >= 3 ? sharp[Math.floor(sharp.length / 2)]! : null
  const verdicts = slots.map((s): Verdict => {
    if (s.photo == null) return 'missing'
    const ph = photos[s.photo]!
    if (median != null && ph.sharp != null && ph.sharp < BLUR_RATIO * median) return 'soft'
    if (ph.angle != null && (ph.strength ?? 0) >= TILT_STRENGTH && Math.abs(ph.angle) > TILT_MAX) return 'turned'
    return 'ok'
  })
  return { slots, verdicts, unmatched, median }
}

/**
 * Thermal coverage: is every module whole in at least one thermal photo?
 *
 * No module layout is known here, so the test is on the ground itself. A module of length L around a spot is whole in
 * a frame when the spot lies in that frame shrunk by L/2 on every side. The ground that the route set out to cover that
 * way is the planned frames, each shrunk by L/2; a spot of it is covered when it lies in some photo's own footprint
 * shrunk the same. The footprints come from the photos: where each was taken, which way it faced, and the laser's
 * range as the distance (the route's photos look straight down). Planned frames take the photos' median range.
 * Returns the points whose shrunk frame holds an uncovered spot: those are flown again.
 */
export interface Coverage { again: Set<number>; cells: number; open: number; range: number | null; spots: Array<{ x: number; y: number; ok: boolean }> }
export function thermalCoverage(r: ReadRoute, photos: FlownPhoto[], moduleLen: number, step = 0.5): Coverage {
  const none: Coverage = { again: new Set(), cells: 0, open: 0, range: null, spots: [] }
  if (r.lens.key !== 'ir') return none
  const lat0 = r.points[0]!.lat, lon0 = r.points[0]!.lon
  const usable = photos.filter((p) => p.lat != null && p.lon != null && p.heading != null && p.range != null && p.range > 1)
  if (!usable.length) return none
  const ranges = usable.map((p) => p.range!).sort((a, b) => a - b), range = ranges[Math.floor(ranges.length / 2)]!
  const fpx = (r.lens.focal35 * Math.hypot(...r.lens.px)) / Math.hypot(36, 24)
  // a frame on the map: centre, heading, half sizes across and along the heading, shrunk by half a module
  const rect = (xy: XY, heading: number, d: number) => ({ xy, h: (heading * Math.PI) / 180, hw: (d * r.lens.px[0]) / fpx / 2 - moduleLen / 2, hh: (d * r.lens.px[1]) / fpx / 2 - moduleLen / 2 })
  type Rect = ReturnType<typeof rect>
  const inside = (q: Rect, x: number, y: number) => { const dx = x - q.xy[0], dy = y - q.xy[1], a = dx * Math.cos(q.h) - dy * Math.sin(q.h), b = dx * Math.sin(q.h) + dy * Math.cos(q.h); return Math.abs(a) <= q.hw + 1e-9 && Math.abs(b) <= q.hh + 1e-9 }
  const planned = r.points.map((p, i) => ({ i, q: rect(toXY(lat0, lon0, p.lat, p.lon), p.heading, range) })).filter(({ i, q }) => r.points[i]!.pitches.length && q.hw > 0 && q.hh > 0)
  const taken = usable.map((p) => rect(toXY(lat0, lon0, p.lat!, p.lon!), p.heading!, p.range!)).filter((q) => q.hw > 0 && q.hh > 0)
  if (!planned.length) return { ...none, range }
  const reach = Math.max(...planned.map(({ q }) => Math.hypot(q.hw, q.hh)))
  const xs = planned.map(({ q }) => q.xy[0]), ys = planned.map(({ q }) => q.xy[1])
  const again = new Set<number>(), spots: Coverage['spots'] = []
  let cells = 0, open = 0
  for (let x = Math.min(...xs) - reach; x <= Math.max(...xs) + reach; x += step) for (let y = Math.min(...ys) - reach; y <= Math.max(...ys) + reach; y += step) {
    const mine = planned.filter(({ q }) => inside(q, x, y))
    if (!mine.length) continue
    cells++
    const ok = taken.some((q) => inside(q, x, y))
    spots.push({ x, y, ok })
    if (!ok) { open++; for (const { i } of mine) again.add(i) }
  }
  return { again, cells, open, range, spots }
}

/** the points to fly again, as a route: the points of the photos asked for, and every point only passed through */
export function retakePlan(r: ReadRoute, again: Set<number>, battery: number | null = null): WpPlan & { kept: number[]; origin: { lat: number; lon: number }; parts: Array<[number, number]> } {
  const kept = r.points.map((_, i) => i).filter((i) => again.has(i) || !r.points[i]!.pitches.length)
  // no climb out of a face with nothing to fly before it, nor down onto a face with nothing to fly after it
  const shooting = (i: number) => r.points[i]!.pitches.length > 0
  const useful = kept.filter((i, n) => shooting(i) || (kept.slice(0, n).some(shooting) && kept.slice(n + 1).some(shooting)))
  const lat0 = r.points[useful[0] ?? 0]!.lat, lon0 = r.points[useful[0] ?? 0]!.lon
  const shots: WpShot[] = useful.map((i) => {
    const p = r.points[i]!
    return { at: toXY(lat0, lon0, p.lat, p.lon), height: p.height, row: 0, heading: p.heading, transit: !p.pitches.length,
      pitch: p.pitches[0], more: p.pitches.slice(1), tag: p.tags[0] || undefined }
  })
  const photoHeights = shots.filter((x) => !x.transit).map((x) => x.height)
  return {
    shots, heading: shots[0]?.heading ?? 0, gimbalPitch: shots[0]?.pitch ?? -90, height: photoHeights.length ? Math.max(...photoHeights) : 0, travel: r.travel, manualYaw: false,
    ...routeTime(shots), kept: useful, origin: { lat: lat0, lon: lon0 }, parts: splitRoute(shots, battery),
  }
}

/** the retake route as .kmz files (one per part) */
export function retakeKmz(r: ReadRoute, again: Set<number>, battery: number | null = null, created = Date.now()): Uint8Array[] {
  const p = retakePlan(r, again, battery)
  if (!p.shots.some((x) => !x.transit)) throw new Error('empty')
  return p.parts.map(([a, b]) => { const shots = p.shots.slice(a, b); return routeKmz({ ...p, shots, ...routeTime(shots) }, r.lens, p.origin.lat, p.origin.lon, created) })
}

/** sharpness and line turn of one photo, from a 1024-px square at its centre read at half size */
export async function photoQuality(file: Blob): Promise<{ sharp: number; angle: number; strength: number }> {
  const { lineAngle } = await import('./tileAngle')
  const probe = await createImageBitmap(file)
  const W0 = probe.width, H0 = probe.height
  probe.close()
  const half = await createImageBitmap(file, { resizeWidth: Math.round(W0 / 2), resizeHeight: Math.round(H0 / 2), resizeQuality: 'high' })
  const S = Math.min(1024, half.width, half.height)
  const c = document.createElement('canvas')
  c.width = S; c.height = S
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.drawImage(half, (half.width - S) / 2, (half.height - S) / 2, S, S, 0, 0, S, S)
  half.close()
  const rgba = g.getImageData(0, 0, S, S).data
  const gray = new Float32Array(S * S)
  for (let i = 0; i < S * S; i++) gray[i] = 0.299 * rgba[i * 4]! + 0.587 * rgba[i * 4 + 1]! + 0.114 * rgba[i * 4 + 2]!
  return { sharp: laplaceVar(gray, S, S), ...lineAngle({ width: S, height: S, data: gray }) }
}

/** variance of the 4-neighbour Laplacian: falls fast when a photo is out of focus or smeared */
export function laplaceVar(gray: ArrayLike<number>, w: number, h: number): number {
  let sum = 0, sum2 = 0, n = 0
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, v = gray[i - 1]! + gray[i + 1]! + gray[i - w]! + gray[i + w]! - 4 * gray[i]!
    sum += v; sum2 += v * v; n++
  }
  return n ? sum2 / n - (sum / n) ** 2 : 0
}
