/*
 * Thermal routes over solar modules: what is particular to them. The route itself is the roof route (lib/roofRoute.ts)
 * with the thermal lens: rows at one distance from the modules, the gimbal tilted with their pitch.
 *
 *  - The pitch of the modules is measured, not read off the overview photo (that read 21° for a 25° roof): two or
 *    three photos with the centre of the screen (the laser range finder) on the array, low and high. Each file gives
 *    the spot's place on the map and the range; the spot's height is the camera's height + range × sin(gimbal pitch),
 *    finer than the 0.1 m the file writes for the spot's altitude.
 *  - One pixel must cover 3 cm at most; SPECTRA's module plan wants the gimbal steeper than −70°. Both are limits of
 *    the roof planner for the thermal lens.
 *  - The sun mirrored in the glass: a hot streak that is not a fault. Warned when the mirrored sun comes within
 *    GLARE_DEG of the camera's line of sight.
 */
import type { PhotoMeta } from './photoMeta'
import { toXY } from './facadeRoute'
import { LENSES, norm180, type Settings } from './roofRoute'

const rad = (d: number) => (d * Math.PI) / 180
const deg = (r: number) => (r * 180) / Math.PI
const IR = LENSES.find((l) => l.key === 'ir')!
const DIAG_35 = Math.hypot(36, 24)

/**
 * Flown as SPECTRA reads solar photos (doc 61, 17 Dec 2026): straight down, one heading for the whole route. The
 * aircraft faces along the lines (a quarter turn from up the slope, lines along the eave), which puts the frame's long
 * side across them; frames overlap by a module's length and a margin.
 */
export const SOLAR_DEFAULTS: Partial<Settings> = { lens: 'ir', distance: 20, pitch: 15, tilt: 15, fix: 1, lines: 'eave', module: 2.3 }
/** how far each laser spot's height may be out (range ±, gimbal angle, hover): used only to say how sure the pitch is */
export const SPOT_ERR_M = 0.05
export const GLARE_DEG = 20

/** what one thermal pixel covers at a distance, cm; and the farthest distance that keeps it within `cm` */
export const irPx = (IR.focal35 * Math.hypot(...IR.px)) / DIAG_35
export const irGsdCm = (distance: number) => (distance / irPx) * 100
export const irMaxDistance = (cm: number) => Math.floor(((cm / 100) * irPx) * 2) / 2

export interface Spot { x: number; y: number; z: number }
export type SpotError = 'no-laser' | 'no-height' | 'takeoff'
/** the laser spots of the photos: metres east / north of the first, and above the take-off point */
export function laserSpots(ms: PhotoMeta[]): { spots: Spot[]; error: SpotError | null; rtk: boolean } {
  if (ms.some((m) => !m.lrfOk || m.lrfLat == null || m.lrfLon == null)) return { spots: [], error: 'no-laser', rtk: false }
  const z = (m: PhotoMeta) =>
    m.relAlt != null && m.lrfDistance != null && m.gimbalPitch != null ? m.relAlt + m.lrfDistance * Math.sin(rad(m.gimbalPitch))
    : m.relAlt != null && m.absAlt != null && m.lrfAbsAlt != null ? m.relAlt - (m.absAlt - m.lrfAbsAlt) : null
  const zs = ms.map(z)
  if (zs.some((v) => v == null)) return { spots: [], error: 'no-height', rtk: false }
  const levels = ms.filter((m) => m.absAlt != null && m.relAlt != null).map((m) => m.absAlt! - m.relAlt!)
  if (levels.length > 1 && Math.max(...levels) - Math.min(...levels) > 0.5) return { spots: [], error: 'takeoff', rtk: false }
  const lat0 = ms[0]!.lrfLat!, lon0 = ms[0]!.lrfLon!
  return { spots: ms.map((m, i) => { const [x, y] = toXY(lat0, lon0, m.lrfLat!, m.lrfLon!); return { x, y, z: zs[i]! } }), error: null, rtk: ms.every((m) => m.rtkFlag === 50) }
}

export interface Slope {
  /** degrees from level */
  pitch: number
  /** compass direction that goes up the slope */
  up: number
  /** how far apart the spots are along that direction, on the map, and how much higher the top one is */
  run: number; rise: number
  /** about how far the pitch may be out, from SPOT_ERR_M on each spot over that run */
  err: number
  /** three spots or more: the plane through them; two: the line between them, taken as straight up the slope */
  plane: boolean
}
/** the pitch of a surface from laser spots on it; null when they are too close together to tell (under 1 m) */
export function slopeFrom(spots: Spot[]): Slope | null {
  if (spots.length < 2) return null
  let a = 0, b = 0, plane = false
  if (spots.length >= 3) {
    // z = a·x + b·y + c by least squares
    const n = spots.length, mx = spots.reduce((s, p) => s + p.x, 0) / n, my = spots.reduce((s, p) => s + p.y, 0) / n, mz = spots.reduce((s, p) => s + p.z, 0) / n
    let sxx = 0, sxy = 0, syy = 0, sxz = 0, syz = 0
    for (const p of spots) { const dx = p.x - mx, dy = p.y - my, dz = p.z - mz; sxx += dx * dx; sxy += dx * dy; syy += dy * dy; sxz += dx * dz; syz += dy * dz }
    const det = sxx * syy - sxy * sxy
    // spots nearly in one line cannot give a plane: fall back on the two furthest apart in height
    if (det > 0.05 * (sxx + syy) ** 2 / 4 && sxx + syy > 1) { a = (sxz * syy - syz * sxy) / det; b = (syz * sxx - sxz * sxy) / det; plane = true }
  }
  if (!plane) {
    const lo = spots.reduce((p, q) => (q.z < p.z ? q : p)), hi = spots.reduce((p, q) => (q.z > p.z ? q : p))
    const dx = hi.x - lo.x, dy = hi.y - lo.y, d2 = dx * dx + dy * dy
    if (d2 < 1) return null
    a = ((hi.z - lo.z) * dx) / d2; b = ((hi.z - lo.z) * dy) / d2
  }
  const g = Math.hypot(a, b)
  const ux = g > 1e-9 ? a / g : 0, uy = g > 1e-9 ? b / g : 1
  const along = spots.map((p) => p.x * ux + p.y * uy), run = Math.max(...along) - Math.min(...along)
  if (run < 1) return null
  return { pitch: deg(Math.atan(g)), up: norm180(deg(Math.atan2(ux, uy))), run, rise: g * run, err: deg(Math.atan((SPOT_ERR_M * Math.SQRT2) / run)), plane }
}

/**
 * How far the sun's mirror image in the modules is from the camera's line of sight, degrees (small = glare in the
 * photo). `up` = the direction up the slope (the aircraft's heading), `pitch` of the modules, `tilt` of the gimbal up
 * the slope from straight down. Null when the sun is down or behind the modules.
 */
export function glareAngle(up: number, pitch: number, tilt: number, sunAzimuth: number, sunElevation: number): number | null {
  if (sunElevation <= 0) return null
  const h = rad(up), th = rad(pitch), t = rad(tilt), az = rad(sunAzimuth), el = rad(sunElevation)
  const v = [Math.sin(h), Math.cos(h), 0]                                      // up the slope on the map
  const n = [-Math.sin(th) * v[0]!, -Math.sin(th) * v[1]!, Math.cos(th)]       // out of the modules
  const sun = [Math.cos(el) * Math.sin(az), Math.cos(el) * Math.cos(az), Math.sin(el)]
  const cam = [-Math.sin(t) * v[0]!, -Math.sin(t) * v[1]!, Math.cos(t)]         // from the modules to the camera
  const ns = n[0]! * sun[0]! + n[1]! * sun[1]! + n[2]! * sun[2]!
  if (ns <= 0) return null
  const r = n.map((c, i) => 2 * ns * c - sun[i]!)
  return deg(Math.acos(Math.max(-1, Math.min(1, r[0]! * cam[0]! + r[1]! * cam[1]! + r[2]! * cam[2]!))))
}
