/*
 * A close-up photo route up and down one wall, from two photos aimed at the wall's two top corners.
 *
 * The pilot hovers in front of the wall and takes two photos with the centre of the screen (where the laser range
 * finder points) on the top-left and on the top-right of the part to cover. Each file gives the spot the laser hit.
 * The two spots give the wall's line on the map, its width, the height of its top and the direction that faces it
 * squarely. The bottom is not aimed at: what stands at the foot of a wall catches the laser first. It is a height
 * above the take-off point instead. The route is written as a DJI WPML file (.kmz) for DJI Pilot 2. This app never
 * flies the aircraft.
 *
 * Checked on real Matrice 4T wide-camera files (11 Dec 2026, RTK fix, three stand points 7–17 m from a wall, aimed
 * straight and up to 45° to the side): the two top corners came out within about 0.1 m of each other from every stand
 * point; the bottom corners landed 1–1.3 m in front of the wall, on the ground and on parked cars.
 * LRFTargetAbsAlt is written to 0.1 m.
 */
import type { PhotoMeta } from './photoMeta'
import { HOVER_S, LENSES, MIN_CLEARANCE, MIN_TRAVEL_ABOVE, MAX_POINTS, OVERLAP, SPEED, TRAVEL_DEFAULT, norm180, routeKmz, sameDay, type Lens, type WpPlan, type WpShot, type XY } from './roofRoute'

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
}
export const FACADE_DEFAULTS: FacadeSettings = { lens: 'tele', distance: 10, proud: 0, margin: 0.5, bottom: 0, floor: 3, travel: null }
/** fixed limits: nobody can switch these off */
export const MIN_FLOOR = 2, MAX_MARGIN = 5
/** a row this near above the lowest flying height is photographed from that height too (two points must not sit on top of each other) */
const FLOOR_JOIN = 0.6
/** the two photos' take-off levels may differ by this much (0.1 m steps in the file, hover ±0.1 m) */
const SAME_TAKEOFF = 0.5

export type FBlock = 'no-laser' | 'no-rel-alt' | 'no-position' | 'no-rtk' | 'same-spot' | 'sides' | 'takeoff' | 'clearance' | 'travel' | 'empty'
export type FWarn = 'other-day' | 'oblique' | 'uneven' | 'parts' | 'not-wide'

/** one photo: where its centre falls on the wall (u along the wall from the left spot, z above take-off) */
export interface FPhoto { u: number; z: number; row: number; col: number; point: number; pitch: number; half: [number, number] }
export interface FPoint extends WpShot { u: number }
export interface FacadePlan extends WpPlan {
  shots: FPoint[]
  photos: FPhoto[]
  /** where the points' metres are counted from: the first photo's laser spot */
  origin: { lat: number; lon: number }
  /** the two laser spots, left and right as seen facing the wall: metres along the wall and above take-off */
  spots: [{ u: number; z: number }, { u: number; z: number }]
  /** the part covered: along the wall and in height above take-off */
  left: number; right: number; top: number; bottom: number
  width: number
  frame: [number, number]; mmPerPx: number
  rows: number; cols: number
  heightMin: number
  clearance: number
  /** where each stand point was, metres in front of the wall's line and along it (for the side view) */
  stand: Array<{ u: number; out: number; z: number }>
  /** the route cut into files of at most MAX_POINTS points: [first, end) of `shots` */
  parts: Array<[number, number]>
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

export function planFacade(a: PhotoMeta | null, b: PhotoMeta | null, s: FacadeSettings, now = new Date()): FacadePlan {
  const blocks: FBlock[] = [], warns: FWarn[] = []
  const lens = LENSES.find((l) => l.key === s.lens)!
  const fpx = (lens.focal35 * Math.hypot(...lens.px)) / DIAG_35
  const frame: [number, number] = [(s.distance * lens.px[0]) / fpx, (s.distance * lens.px[1]) / fpx]
  const none = (): FacadePlan => ({
    shots: [], photos: [], heading: 0, gimbalPitch: 0, height: 0, heightMin: 0, travel: 0, lengthM: 0, seconds: 0, manualYaw: false,
    origin: { lat: 0, lon: 0 }, spots: [{ u: 0, z: 0 }, { u: 0, z: 0 }], left: 0, right: 0, top: 0, bottom: s.bottom, width: 0,
    frame, mmPerPx: (frame[0] / lens.px[0]) * 1000, rows: 0, cols: 0, clearance: s.distance - s.proud, stand: [], parts: [], blocks, warns,
  })
  if (!a || !b) return none()
  const both = [a, b]
  if (both.some((m) => !m.lrfOk || m.lrfLat == null || m.lrfLon == null || m.lrfAbsAlt == null)) blocks.push('no-laser')
  if (both.some((m) => m.relAlt == null || m.absAlt == null)) blocks.push('no-rel-alt')
  if (both.some((m) => m.lat == null || m.lon == null)) blocks.push('no-position')
  // near a wall the position is what keeps the aircraft off it: without a fix there is no route
  if (both.some((m) => m.rtkFlag !== 50)) blocks.push('no-rtk')
  if (blocks.length) return none()
  if (both.some((m) => m.takenAt && !sameDay(new Date(m.takenAt), now))) warns.push('other-day')
  if (both.some((m) => m.imageSource && m.imageSource !== 'WideCamera')) warns.push('not-wide')
  if (Math.abs((a.absAlt! - a.relAlt!) - (b.absAlt! - b.relAlt!)) > SAME_TAKEOFF) blocks.push('takeoff')

  // metres east / north of the first photo's laser spot
  const lat0 = a.lrfLat!, lon0 = a.lrfLon!
  const B = toXY(lat0, lon0, b.lrfLat!, b.lrfLon!), W = Math.hypot(B[0], B[1])
  if (W < 1) { blocks.push('same-spot'); return none() }
  let along: XY = [B[0] / W, B[1] / W]
  const cams = both.map((m) => toXY(lat0, lon0, m.lat!, m.lon!))
  // which side of the wall's line the aircraft stood on: +1 = to the left of a → b
  const side = cams.map((c) => Math.sign(along[0] * c[1] - along[1] * c[0]))
  if (side[0] === 0 || side[0] !== side[1]) { blocks.push('sides'); return none() }
  // out of the wall, towards the aircraft; facing the wall, "along" must run from left to right
  const out: XY = side[0]! > 0 ? [-along[1], along[0]] : [along[1], -along[0]]
  const face: XY = [-out[0], -out[1]]
  let first = a, second = b, origin: XY = [0, 0]
  if (along[0] * face[1] - along[1] * face[0] < 0) { along = [-along[0], -along[1]]; first = b; second = a; origin = B }   // a was the right-hand spot
  const zL = spotHeight(first), zR = spotHeight(second)
  if (Math.abs(zL - zR) > 1) warns.push('uneven')
  // how squarely the laser met the wall: a glancing shot stretches the spot and the compass error with it
  for (let i = 0; i < 2; i++) {
    const c = cams[i]!, t = i === 0 ? [0, 0] : B, v: XY = [c[0] - t[0]!, c[1] - t[1]!], d = Math.hypot(v[0], v[1])
    if (d > 0 && Math.abs(v[0] * out[0] + v[1] * out[1]) / d < Math.cos(rad(60))) { warns.push('oblique'); break }
  }

  const margin = Math.max(0, Math.min(MAX_MARGIN, s.margin))
  const left = -margin, right = W + margin, top = Math.max(zL, zR) + margin, bottom = s.bottom
  const clearance = s.distance - s.proud
  if (clearance < MIN_CLEARANCE - 1e-9) blocks.push('clearance')
  const floor = Math.max(MIN_FLOOR, s.floor)
  const stand = cams.map((c, i) => { const r: XY = [c[0] - origin[0], c[1] - origin[1]]; return { u: r[0] * along[0] + r[1] * along[1], out: r[0] * out[0] + r[1] * out[1], z: both[i]!.relAlt! } })
  const base = { origin: { lat: lat0, lon: lon0 }, spots: [{ u: 0, z: zL }, { u: W, z: zR }] as FacadePlan['spots'], left, right, top, bottom, width: W, clearance, stand }
  if (top - bottom < 0.2) { blocks.push('empty'); return { ...none(), ...base } }

  const us = cover(left, right, frame[0]), zs = cover(bottom, top, frame[1]).reverse()   // from the top row down
  const [fw, fh] = frame
  const high = zs.filter((z) => z >= floor + FLOOR_JOIN), low = zs.filter((z) => z < floor + FLOOR_JOIN)
  const where = (u: number): XY => [origin[0] + along[0] * u + out[0] * s.distance, origin[1] + along[1] * u + out[1] * s.distance]
  const shots: FPoint[] = [], photos: FPhoto[] = []
  const lanes = [...high.map((z) => ({ height: z, zs: [z] })), ...(low.length ? [{ height: floor, zs: low }] : [])]
  lanes.forEach((lane, r) => {
    const cols = us.map((u, c) => ({ u, c }))
    if (r % 2 === 1) cols.reverse()
    cols.forEach(({ u, c }, n) => {
      // at a point with several photos the gimbal goes down at one point and back up at the next
      const zs = n % 2 === 1 ? [...lane.zs].reverse() : lane.zs
      const pitches = zs.map((z) => deg(Math.atan2(z - lane.height, s.distance)))
      zs.forEach((z, k) => { const stretch = 1 / Math.cos(rad(pitches[k]!)); photos.push({ u, z, row: r + lane.zs.indexOf(z), col: c, point: shots.length, pitch: pitches[k]!, half: [(fw / 2) * stretch, (fh / 2) * stretch * stretch] }) })
      shots.push({ at: where(u), height: lane.height, row: r, pitch: pitches[0]!, more: pitches.slice(1), u })
    })
  })
  const height = Math.max(...shots.map((x) => x.height)), heightMin = Math.min(...shots.map((x) => x.height))
  const travel = s.travel ?? Math.ceil(height + TRAVEL_DEFAULT)
  if (travel < height + MIN_TRAVEL_ABOVE - 1e-9) blocks.push('travel')
  const parts: Array<[number, number]> = []
  for (let i = 0; i < shots.length; i += MAX_POINTS) parts.push([i, Math.min(shots.length, i + MAX_POINTS)])
  if (parts.length > 1) warns.push('parts')
  const lengthM = shots.slice(1).reduce((sum, x, i) => sum + Math.hypot(x.at[0] - shots[i]!.at[0], x.at[1] - shots[i]!.at[1], x.height - shots[i]!.height), 0)
  return {
    ...base, shots, photos, heading: norm180(deg(Math.atan2(face[0], face[1]))), gimbalPitch: 0, height, heightMin, travel, manualYaw: false,
    lengthM, seconds: Math.round(lengthM / SPEED + photos.length * (HOVER_S + 5)),
    frame, mmPerPx: (fw / lens.px[0]) * 1000, rows: zs.length, cols: us.length, parts, blocks, warns,
  }
}

/** The route as .kmz files, one per part. Refuses a blocked plan. */
export function facadeKmz(p: FacadePlan, s: FacadeSettings, created = Date.now()): Uint8Array[] {
  if (p.blocks.length || !p.shots.length) throw new Error(`blocked: ${p.blocks.join(', ') || 'empty'}`)
  const lens = LENSES.find((l) => l.key === s.lens)!
  return p.parts.map(([from, to]) => {
    const shots = p.shots.slice(from, to)
    const lengthM = shots.slice(1).reduce((sum, x, i) => sum + Math.hypot(x.at[0] - shots[i]!.at[0], x.at[1] - shots[i]!.at[1], x.height - shots[i]!.height), 0)
    const n = shots.reduce((sum, x) => sum + 1 + (x.more?.length ?? 0), 0)
    return routeKmz({ ...p, shots, lengthM, seconds: Math.round(lengthM / SPEED + n * (HOVER_S + 5)) }, lens, p.origin.lat, p.origin.lon, created)
  })
}
