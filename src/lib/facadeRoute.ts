/*
 * A close-up photo route up and down one wall, from photos aimed along the wall's top edge.
 *
 * The pilot hovers in front of the wall and takes photos with the centre of the screen (where the laser range finder
 * points) on the top edge of the part to cover: its two top corners, and for a gable or any top that is not level
 * every point where the edge turns (the apex), up to MAX_SPOTS. Each file gives the spot the laser hit. The two
 * outermost spots give the wall's line on the map, its width and the direction that faces it squarely; all the spots,
 * joined from left to right, are the top edge. The bottom is not aimed at: what stands at the foot of a wall catches the laser first. It is a height
 * above the take-off point instead. The route is written as a DJI WPML file (.kmz) for DJI Pilot 2. This app never
 * flies the aircraft.
 *
 * Checked on real Matrice 4T wide-camera files (11 Dec 2026, RTK fix, three stand points 7–17 m from a wall, aimed
 * straight and up to 45° to the side): the two top corners came out within about 0.1 m of each other from every stand
 * point; the bottom corners landed 1–1.3 m in front of the wall, on the ground and on parked cars.
 * LRFTargetAbsAlt is written to 0.1 m.
 */
import type { PhotoMeta } from './photoMeta'
import { LENSES, MIN_CLEARANCE, MIN_TRAVEL_ABOVE, OVERLAP, TRAVEL_DEFAULT, norm180, routeKmz, routeTime, sameDay, splitRoute, type Lens, type WpPlan, type WpShot, type XY } from './roofRoute'

const rad = (d: number) => (d * Math.PI) / 180
const deg = (r: number) => (r * 180) / Math.PI
const DIAG_35 = Math.hypot(36, 24)

export interface FacadeSettings {
  lens: Lens['key']
  /** metres from the camera to the wall's line (the line through the two laser spots) */
  distance: number
  /** how far the part of the wall that sticks out most comes in front of that line, metres */
  proud: number
  /** extra covered beyond the two aimed spots: to the left, to the right and above, metres */
  margin: number
  /** cover the wall down to this height above the take-off point */
  bottom: number
  /** the aircraft never flies lower than this above the take-off point; what is lower is photographed looking down */
  floor: number
  /** take-off security height; null = the highest point + TRAVEL_DEFAULT */
  travel: number | null
  /**
   * Fly without an RTK fix. Plain GNSS is metres out, both where the wall was measured and where the aircraft flies, so
   * the camera then keeps NO_RTK_CLEARANCE from whatever sticks out most, instead of 5 m.
   */
  noRtk?: boolean
  /** minutes one battery may fly; the route is cut into files that each fit. Null = cut at 150 points only */
  battery: number | null
}
export const FACADE_DEFAULTS: FacadeSettings = { lens: 'tele', distance: 10, proud: 0, margin: 0.5, bottom: 0, floor: 3, travel: null, battery: null }
/** fixed limits: nobody can switch these off */
export const MIN_FLOOR = 2, MAX_MARGIN = 5
/** a row this near above the lowest flying height is photographed from that height too (two points must not sit on top of each other) */
const FLOOR_JOIN = 0.6
/** the two photos' take-off levels may differ by this much (0.1 m steps in the file, hover ±0.1 m) */
const SAME_TAKEOFF = 0.5

export type FBlock = 'no-laser' | 'no-rel-alt' | 'no-position' | 'no-rtk' | 'same-spot' | 'sides' | 'takeoff' | 'clearance' | 'travel' | 'empty'
export const NO_RTK_CLEARANCE = 8
export type FWarn = 'no-rtk' | 'other-day' | 'oblique' | 'uneven' | 'parts' | 'not-wide' | 'off-wall'
export const MAX_SPOTS = 5
/** a spot between the two outermost ones this far in front of or behind their line is not on the same wall */
const OFF_WALL = 0.5

/** one photo: where its centre falls on the wall (u along the wall from the left spot, z above take-off) */
export interface FPhoto { u: number; z: number; row: number; col: number; point: number; pitch: number; half: [number, number] }
export interface FPoint extends WpShot { u: number }
export interface FacadePlan extends WpPlan {
  shots: FPoint[]
  photos: FPhoto[]
  /** where the points' metres are counted from: the first photo's laser spot */
  origin: { lat: number; lon: number }
  /** the laser spots from left to right as seen facing the wall: metres along the wall and above take-off; `n` = which photo */
  spots: Array<{ u: number; z: number; n: number }>
  /** the top edge of the part covered (the spots raised by the margin and carried out to both sides), left to right */
  edge: Array<{ u: number; z: number }>
  /** the part covered: along the wall and in height above take-off (`top` = the highest point of the edge) */
  left: number; right: number; top: number; bottom: number
  width: number
  frame: [number, number]; mmPerPx: number
  rows: number; cols: number
  heightMin: number
  clearance: number
  /** where each stand point was, metres in front of the wall's line and along it (for the side view) */
  stand: Array<{ u: number; out: number; z: number }>
  /** the route cut into files (150 points, or a battery each): [first, end) of `shots`, and each file's seconds */
  parts: Array<[number, number]>
  partSeconds: number[]
  blocks: FBlock[]; warns: FWarn[]
}

/** a WGS84 position → metres east / north of another (the inverse of roofRoute's toLonLat) */
export function toXY(lat0: number, lon0: number, lat: number, lon: number): XY {
  const a = 6378137, e2 = 0.00669437999014, sin = Math.sin(rad(lat0)), w = Math.sqrt(1 - e2 * sin * sin)
  const north = (a * (1 - e2)) / (w * w * w), east = (a / w) * Math.cos(rad(lat0))
  return [rad(lon - lon0) * east, rad(lat - lat0) * north]
}

/** centres of frames of `size` covering lo..hi with the overlap; a span smaller than one frame gets one, centred */
export function cover(lo: number, hi: number, size: number): number[] {
  const L = hi - lo
  if (L <= size) return [(lo + hi) / 2]
  const n = Math.ceil((L - size) / (size * (1 - OVERLAP)) - 1e-9) + 1, step = (L - size) / (n - 1)
  return Array.from({ length: n }, (_, i) => lo + size / 2 + i * step)
}

/** height of the laser spot above the take-off point */
const spotHeight = (m: PhotoMeta) => m.relAlt! - (m.absAlt! - m.lrfAbsAlt!)

export function planFacade(all: Array<PhotoMeta | null>, s: FacadeSettings, now = new Date()): FacadePlan {
  const blocks: FBlock[] = [], warns: FWarn[] = []
  const lens = LENSES.find((l) => l.key === s.lens)!
  const fpx = (lens.focal35 * Math.hypot(...lens.px)) / DIAG_35
  const frame: [number, number] = [(s.distance * lens.px[0]) / fpx, (s.distance * lens.px[1]) / fpx]
  const none = (): FacadePlan => ({
    shots: [], photos: [], heading: 0, gimbalPitch: 0, height: 0, heightMin: 0, travel: 0, lengthM: 0, seconds: 0, manualYaw: false,
    origin: { lat: 0, lon: 0 }, spots: [], edge: [], left: 0, right: 0, top: 0, bottom: s.bottom, width: 0,
    frame, mmPerPx: (frame[0] / lens.px[0]) * 1000, rows: 0, cols: 0, clearance: s.distance - s.proud, stand: [], parts: [], partSeconds: [], blocks, warns,
  })
  const ms = all.filter((m): m is PhotoMeta => !!m).slice(0, MAX_SPOTS)
  if (ms.length < 2) return none()
  if (ms.some((m) => !m.lrfOk || m.lrfLat == null || m.lrfLon == null || m.lrfAbsAlt == null)) blocks.push('no-laser')
  if (ms.some((m) => m.relAlt == null || m.absAlt == null)) blocks.push('no-rel-alt')
  if (ms.some((m) => m.lat == null || m.lon == null)) blocks.push('no-position')
  // near a wall the position is what keeps the aircraft off it: without a fix there is no route
  const fixed = ms.every((m) => m.rtkFlag === 50)
  if (!fixed && !s.noRtk) blocks.push('no-rtk')
  if (blocks.length) return none()
  if (!fixed) warns.push('no-rtk')
  if (ms.some((m) => m.takenAt && !sameDay(new Date(m.takenAt), now))) warns.push('other-day')
  if (ms.some((m) => m.imageSource && m.imageSource !== 'WideCamera')) warns.push('not-wide')
  const levels = ms.map((m) => m.absAlt! - m.relAlt!)
  if (Math.max(...levels) - Math.min(...levels) > SAME_TAKEOFF) blocks.push('takeoff')

  // metres east / north of the first photo's laser spot
  const lat0 = ms[0]!.lrfLat!, lon0 = ms[0]!.lrfLon!
  const hit = ms.map((m) => toXY(lat0, lon0, m.lrfLat!, m.lrfLon!)), cams = ms.map((m) => toXY(lat0, lon0, m.lat!, m.lon!))
  // the wall's line runs through the two spots furthest apart
  let ia = 0, ib = 1, W = 0
  for (let i = 0; i < hit.length; i++) for (let j = i + 1; j < hit.length; j++) { const d = Math.hypot(hit[j]![0] - hit[i]![0], hit[j]![1] - hit[i]![1]); if (d > W) { W = d; ia = i; ib = j } }
  if (W < 1) { blocks.push('same-spot'); return none() }
  const A = hit[ia]!, B = hit[ib]!
  let along: XY = [(B[0] - A[0]) / W, (B[1] - A[1]) / W]
  // which side of the wall's line the aircraft stood on: +1 = to the left of A → B
  const side = cams.map((c) => Math.sign(along[0] * (c[1] - A[1]) - along[1] * (c[0] - A[0])))
  if (side[0] === 0 || side.some((x) => x !== side[0])) { blocks.push('sides'); return none() }
  // out of the wall, towards the aircraft; facing the wall, "along" must run from left to right
  const out: XY = side[0]! > 0 ? [-along[1], along[0]] : [along[1], -along[0]]
  const face: XY = [-out[0], -out[1]]
  let origin = A
  if (along[0] * face[1] - along[1] * face[0] < 0) { along = [-along[0], -along[1]]; origin = B }   // A was the right-hand spot
  const rel = (p: XY) => { const r: XY = [p[0] - origin[0], p[1] - origin[1]]; return { u: r[0] * along[0] + r[1] * along[1], out: r[0] * out[0] + r[1] * out[1] } }
  const placed = ms.map((m, n) => ({ ...rel(hit[n]!), z: spotHeight(m), n }))
  if (placed.some((x) => Math.abs(x.out) > OFF_WALL)) warns.push('off-wall')
  const spots = placed.map(({ u, z, n }) => ({ u, z, n })).sort((p, q) => p.u - q.u)
  if (spots.length === 2 && Math.abs(spots[0]!.z - spots[1]!.z) > 1) warns.push('uneven')
  // how squarely the laser met the wall: a glancing shot stretches the spot and the compass error with it
  if (cams.some((c, i) => { const v: XY = [c[0] - hit[i]![0], c[1] - hit[i]![1]], d = Math.hypot(v[0], v[1]); return d > 0 && Math.abs(v[0] * out[0] + v[1] * out[1]) / d < Math.cos(rad(60)) })) warns.push('oblique')

  const margin = Math.max(0, Math.min(MAX_MARGIN, s.margin))
  const left = -margin, right = W + margin, bottom = s.bottom
  // the top edge: the spots joined left to right, raised by the margin, level beyond the outermost two
  const edge = [{ u: left, z: spots[0]!.z + margin }, ...spots.map((p) => ({ u: p.u, z: p.z + margin })), { u: right, z: spots.at(-1)!.z + margin }]
  const edgeAt = (u: number) => { for (let i = 1; i < edge.length; i++) { const p = edge[i - 1]!, q = edge[i]!; if (u <= q.u || i === edge.length - 1) return q.u - p.u < 1e-9 ? Math.max(p.z, q.z) : p.z + ((q.z - p.z) * (Math.min(q.u, Math.max(p.u, u)) - p.u)) / (q.u - p.u) } return edge[0]!.z }
  /** the highest the edge gets between two places along the wall */
  const edgeOver = (u0: number, u1: number) => { const a = Math.max(left, u0), b = Math.min(right, u1); return a > b ? -Infinity : Math.max(edgeAt(a), edgeAt(b), ...edge.filter((p) => p.u > a && p.u < b).map((p) => p.z)) }
  const top = Math.max(...edge.map((p) => p.z))
  const clearance = s.distance - s.proud
  if (clearance < (fixed ? MIN_CLEARANCE : NO_RTK_CLEARANCE) - 1e-9) blocks.push('clearance')
  const floor = Math.max(MIN_FLOOR, s.floor)
  const stand = cams.map((c, i) => ({ ...rel(c), z: ms[i]!.relAlt! }))
  const base = { origin: { lat: lat0, lon: lon0 }, spots, edge, left, right, top, bottom, width: W, clearance, stand }
  if (top - bottom < 0.2) { blocks.push('empty'); return { ...none(), ...base } }

  const us = cover(left, right, frame[0]), zs = cover(bottom, top, frame[1]).reverse()   // from the top row down
  const [fw, fh] = frame
  // a frame is flown only where some of the wall is in it: under a gable the upper rows are short
  const wanted = (u: number, z: number) => z - fh / 2 < edgeOver(u - fw / 2, u + fw / 2) - 0.02
  const high = zs.filter((z) => z >= floor + FLOOR_JOIN), low = zs.filter((z) => z < floor + FLOOR_JOIN)
  const where = (u: number): XY => [origin[0] + along[0] * u + out[0] * s.distance, origin[1] + along[1] * u + out[1] * s.distance]
  const shots: FPoint[] = [], photos: FPhoto[] = []
  const lanes = [...high.map((z) => ({ height: z, zs: [z] })), ...(low.length ? [{ height: floor, zs: low }] : [])]
  let flown = 0
  for (const lane of lanes) {
    const cols = us.map((u, c) => ({ u, c, zs: lane.zs.filter((z) => wanted(u, z)) })).filter((x) => x.zs.length)
    if (!cols.length) continue
    if (flown % 2 === 1) cols.reverse()
    cols.forEach(({ u, c, zs: mine }, n) => {
      // at a point with several photos the gimbal goes down at one point and back up at the next
      const order = n % 2 === 1 ? [...mine].reverse() : mine
      const pitches = order.map((z) => deg(Math.atan2(z - lane.height, s.distance)))
      order.forEach((z, k) => { const stretch = 1 / Math.cos(rad(pitches[k]!)); photos.push({ u, z, row: zs.indexOf(z), col: c, point: shots.length, pitch: pitches[k]!, half: [(fw / 2) * stretch, (fh / 2) * stretch * stretch] }) })
      shots.push({ at: where(u), height: lane.height, row: flown, pitch: pitches[0]!, more: pitches.slice(1), u })
    })
    flown++
  }
  if (!shots.length) { blocks.push('empty'); return { ...none(), ...base } }
  const height = Math.max(...shots.map((x) => x.height)), heightMin = Math.min(...shots.map((x) => x.height))
  const travel = s.travel ?? Math.ceil(height + TRAVEL_DEFAULT)
  if (travel < height + MIN_TRAVEL_ABOVE - 1e-9) blocks.push('travel')
  const parts = splitRoute(shots, s.battery)
  if (parts.length > 1) warns.push('parts')
  const { lengthM, seconds } = routeTime(shots)
  return {
    ...base, shots, photos, heading: norm180(deg(Math.atan2(face[0], face[1]))), gimbalPitch: 0, height, heightMin, travel, manualYaw: false,
    lengthM, seconds, partSeconds: parts.map(([a, z]) => routeTime(shots.slice(a, z)).seconds),
    frame, mmPerPx: (fw / lens.px[0]) * 1000, rows: zs.length, cols: us.length, parts, blocks, warns,
  }
}

/** The route as .kmz files, one per part. Refuses a blocked plan. */
export function facadeKmz(p: FacadePlan, s: FacadeSettings, created = Date.now()): Uint8Array[] {
  if (p.blocks.length || !p.shots.length) throw new Error(`blocked: ${p.blocks.join(', ') || 'empty'}`)
  const lens = LENSES.find((l) => l.key === s.lens)!
  return p.parts.map(([from, to]) => {
    const shots = p.shots.slice(from, to)
    return routeKmz({ ...p, shots, ...routeTime(shots) }, lens, p.origin.lat, p.origin.lon, created)
  })
}
