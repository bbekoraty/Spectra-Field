/*
 * A close-up photo route over one roof face, from one overview photo taken straight down.
 *
 * The pilot marks the face's four corners on the overview photo: eave left, eave right, ridge right, ridge left
 * (seen from the eave looking up). The corners are laid onto the roof level the laser range finder measured, a grid
 * of photo positions is set out from the eave up to the ridge, and the route is written as a DJI WPML file (.kmz)
 * for DJI Pilot 2. This app never flies the aircraft.
 *
 * Checked on real Matrice 4T files (Nov 2026):
 * - A straight-down photo is often written with gimbal roll 180° and yaw ≈ 0° while its top faces south: the top of
 *   the photo faces yaw + roll.
 * - Heights in the file are above the ellipsoid (a photo 6 m above ground reads −20.8 m), and an RTK fix is not
 *   repeatable from one day to the next (the base is set up again). So the route's heights are written relative to
 *   the take-off point, and the roof level is RelativeAltitude − (AbsoluteAltitude − LRFTargetAbsAlt).
 */
import { zipSync, strToU8 } from 'fflate'
import type { PhotoMeta } from './photoMeta'

export type XY = [number, number]            // metres east, north of the overview camera
export type Px = [number, number]            // pixels on the overview photo, from its top-left

const rad = (d: number) => (d * Math.PI) / 180
const deg = (r: number) => (r * 180) / Math.PI
export const norm180 = (d: number) => ((d % 360) + 540) % 360 - 180
const DIAG_35 = Math.hypot(36, 24)

/** Which way the top of the photo faces, degrees from north (the same rule as spectra-frontend's photoHeading). */
export function photoHeading(m: Pick<PhotoMeta, 'gimbalYaw' | 'gimbalPitch' | 'gimbalRoll' | 'flightYaw'>): number | null {
  if (m.gimbalYaw == null) return m.flightYaw != null ? norm180(m.flightYaw) : null
  const nadir = m.gimbalPitch != null && Math.abs(m.gimbalPitch + 90) < 10
  if (!nadir) return norm180(m.gimbalYaw)
  if (m.gimbalRoll != null) return norm180(m.gimbalYaw + m.gimbalRoll)
  if (m.flightYaw != null && Math.abs(norm180(m.gimbalYaw - m.flightYaw)) > 150) return norm180(m.gimbalYaw + 180)
  return norm180(m.gimbalYaw)
}

/** how far the camera was off straight-down, degrees */
export const photoTilt = (m: Pick<PhotoMeta, 'gimbalPitch'>) => (m.gimbalPitch == null ? null : Math.abs(m.gimbalPitch + 90))

/** Roof level (where the laser hit) above the take-off point, and the camera's height above that level. */
export function roofLevel(m: Pick<PhotoMeta, 'relAlt' | 'absAlt' | 'lrfAbsAlt'>): { level: number; cameraAbove: number } | null {
  if (m.relAlt == null || m.absAlt == null || m.lrfAbsAlt == null) return null
  const cameraAbove = m.absAlt - m.lrfAbsAlt
  return { level: m.relAlt - cameraAbove, cameraAbove }
}

// ---- the overview camera: photo pixels ↔ metres on the roof --------------------------------------------------------
export type XYZ = [number, number, number]   // east, north, and height above the level the laser hit
export interface Camera { width: number; height: number; f: number; heading: number; tilt: number; above: number }
/** The roof as a plane: through `at` (on the laser level), rising by `rise` metres per metre along the ground. */
export interface Slope { at: XY; rise: XY }
const FLAT: Slope = { at: [0, 0], rise: [0, 0] }
const heightOn = (sl: Slope, p: XY) => sl.rise[0] * (p[0] - sl.at[0]) + sl.rise[1] * (p[1] - sl.at[1])

export function cameraOf(m: PhotoMeta): Camera | null {
  const heading = photoHeading(m), level = roofLevel(m)
  if (heading == null || !level || !m.width || !m.height || !m.focal35 || m.gimbalPitch == null) return null
  if (level.cameraAbove <= 0.5) return null
  return { width: m.width, height: m.height, f: (m.focal35 * Math.hypot(m.width, m.height)) / DIAG_35, heading, tilt: m.gimbalPitch + 90, above: level.cameraAbove }
}
function axes(c: Camera) {
  const h = rad(c.heading), t = rad(c.tilt)
  const head: XY = [Math.sin(h), Math.cos(h)], right: XY = [Math.cos(h), -Math.sin(h)]
  return {
    right: [right[0], right[1], 0] as const,
    fwd: [head[0] * Math.sin(t), head[1] * Math.sin(t), -Math.cos(t)] as const,
    up: [head[0] * Math.cos(t), head[1] * Math.cos(t), Math.sin(t)] as const,
  }
}
/** a pixel of the overview photo → the spot on the roof under it (the laser level when no slope is given) */
export function toGround(c: Camera, p: Px, sl: Slope = FLAT): XY | null {
  const { right, fwd, up } = axes(c)
  const dx = (p[0] - c.width / 2) / c.f, dy = (p[1] - c.height / 2) / c.f
  const r = [0, 1, 2].map((i) => fwd[i]! + right[i]! * dx - up[i]! * dy)
  // the camera is at (0, 0, above); on the roof: z = rise · (xy − at)
  const den = sl.rise[0] * r[0]! + sl.rise[1] * r[1]! - r[2]!
  if (den < 0.05) return null
  const k = (c.above + sl.rise[0] * sl.at[0] + sl.rise[1] * sl.at[1]) / den
  return k > 0 ? [r[0]! * k, r[1]! * k] : null
}
/** a spot on the roof (z above the laser level) → its pixel on the overview photo */
export function toPhoto(c: Camera, g: XY | XYZ): Px {
  const { right, fwd, up } = axes(c)
  const P = [g[0], g[1], (g[2] ?? 0) - c.above]
  const dot = (a: readonly number[]) => a[0]! * P[0]! + a[1]! * P[1]! + a[2]! * P[2]!
  const z = dot(fwd)
  return [c.width / 2 + (c.f * dot(right)) / z, c.height / 2 - (c.f * dot(up)) / z]
}

// ---- the plan -------------------------------------------------------------------------------------------------------
export interface Lens {
  key: 'tele' | 'mid' | 'wide' | 'ir'; focal35: number; px: [number, number]
  /** the focal length the zoom action sets on the visible camera, when it is not this lens's own */
  zoom?: number
  /** which photos are kept at each point (WPML imageFormat), when not the visible camera alone */
  format?: string
}
/**
 * Matrice 4T: telephoto 168 mm (7× in Pilot 2, 8192 × 6144), medium telephoto 70 mm (3× in Pilot 2: 70 / 24 = 2.9;
 * 8064 × 6048) and the wide camera 24 mm (1×, 4032 × 3024, as its files are), no digital zoom.
 * Thermal: 640 × 512 sensor, 52 mm equivalent, as a real M4T `_T` file of 9 Dec 2026 gives it (12.0 mm lens, 12 µm
 * pixels; the file itself is 1280 × 1024, written at twice the sensor's size).
 * A thermal route keeps the visible photo too, at 24 mm, as Pilot 2's own export names them: `visable,ir`.
 */
export const LENSES: Lens[] = [
  { key: 'tele', focal35: 168, px: [8192, 6144] }, { key: 'mid', focal35: 70, px: [8064, 6048] }, { key: 'wide', focal35: 24, px: [4032, 3024] },
  { key: 'ir', focal35: 52, px: [640, 512], zoom: 24, format: 'visable,ir' },
]
/** thermal work (IEC TS 62446-3, as SPECTRA checks it): one pixel covers 3 cm of module at most */
export const IR_GSD_MAX_CM = 3
/** SPECTRA lays the module plan on photos looking down more steeply than −70°: a thermal route tilts the gimbal 20° at most */
export const IR_MAX_TILT = 20
/** thermal frames overlap by 30 % at least (RTK, heading, wind), and by a module's length + this when that is more */
export const IR_OVERLAP = 0.3, MODULE_MARGIN = 1.2, MAX_OVERLAP = 0.8

export interface Settings {
  lens: Lens['key']
  /** metres from the camera to the roof along the view */
  distance: number
  /** gimbal tilt up the slope from straight down, degrees (0 = straight down; equal to the pitch = square to the roof) */
  tilt: number
  /**
   * Roof pitch in degrees, or null for a flat plan. With a pitch every row follows the slope, so the distance to the
   * roof stays the same from the eave to the ridge; without one every shot flies at one height above the laser level.
   */
  pitch: number | null
  /** flat plan only: how far the roof's highest point is above the spot the laser hit, metres */
  topAbove: number
  /** take-off security height above the take-off point; null = route height + TRAVEL_DEFAULT */
  travel: number | null
  /** turns the whole grid and the aircraft's heading clockwise by this many degrees (after a test flight) */
  trim: number
  /**
   * The true direction of the tile lines, degrees from north, read off a reference close-up (its recorded camera
   * direction plus how far the joints are turned in it). Tile lines repeat every 90°, so the one nearest to the
   * direction the corners give is taken. Null = the corners alone decide.
   */
  lock: number | null
  /**
   * The pilot sets the heading by hand: the aircraft turns to the planned heading at the first point, waits there
   * MANUAL_WAIT_S for the pilot to turn it, and no later point turns it again.
   */
  manualYaw: boolean
  /**
   * Tile courses, in metres along the roof: the tile's length and the batten spacing (one course). With them every
   * course is whole in at least one photo, and the rows step by whole courses from the eave. Null = off.
   */
  tiles: { length: number; spacing: number } | null
  /**
   * One heading for the whole route: quarter turns clockwise from the first face's up-slope direction (0–3). Every
   * face is then photographed straight down with the aircraft facing that way, so the photos of both sides of a gable
   * are the same way up. Null = each face faces up its own slope, the gimbal tilted with it.
   */
  fix: number | null
  /** the heading itself, degrees: set by planRoofs from `fix`, not by the screen */
  heading?: number | null
  /**
   * Thermal routes: the length of one module, metres. Neighbouring frames then overlap by that plus MODULE_MARGIN, so
   * every module is whole in at least one frame. Null = the plain overlap.
   */
  module?: number | null
  /** the lines flown: along the eave (rows, one above the other) or up and down the slope */
  lines: 'eave' | 'slope'
  /** minutes one battery may fly the route for; the route is cut into files that each fit. Null = one file (≤ 150 points) */
  battery: number | null
}
export const DEFAULTS: Settings = { lens: 'tele', distance: 15, tilt: 0, pitch: null, topAbove: 0, travel: null, trim: 0, tiles: null, lock: null, manualYaw: false, battery: null, fix: null, lines: 'eave' }
/** what a battery spends besides the route itself: up to the travel height, out to the first point, back and down */
export const BATTERY_ALLOW = 180
export const BATTERY_DEFAULT = 25, BATTERY_MIN = 8, BATTERY_MAX = 40
/** most faces in one route */
export const MAX_FACES = 6
export const MANUAL_WAIT_S = 25
/** how far the aircraft can be off along the slope with RTK (hover ±0.1 m) plus the corners tapped on the photo */
export const PLACE_ERR = 0.15
/** the frame beyond the eave and the ridge in tile mode, metres along the roof */
export const TILE_MARGIN = 0.3
export const MAX_TRIM = 10
export const OVERLAP = 0.2, MARGIN = 0.3, HOVER_S = 1.5
/** fixed limits: nobody can switch these off */
export const MIN_CLEARANCE = 5, MIN_TRAVEL_ABOVE = 2, TRAVEL_DEFAULT = 5, MAX_POINTS = 150, MAX_TILT_WARN = 5, MAX_PITCH = 50, PITCH_DOUBT = 10
export const SPEED = 1.5, TRANSIT_SPEED = 3

export interface Shot {
  /** where the camera stands, metres from the overview camera, and its height above the take-off point */
  at: XY; height: number
  /** the centre of the photo on the roof and the frame's corners (with their heights above the laser level) */
  target: XYZ; frame: [XYZ, XYZ, XYZ, XYZ]
  row: number; col: number
  /** metres up the slope from the eave, on the ground plan: of the target and of the camera */
  v: number; vAt: number
}
export type Block = 'gsd' | 'small' | 'no-laser' | 'no-rel-alt' | 'no-position' | 'no-camera' | 'corners' | 'order' | 'clearance' | 'travel' | 'empty' | 'tile-close'
export type Warn = 'no-rtk' | 'tilted' | 'other-day' | 'many' | 'not-wide' | 'pitch-doubt' | 'lock-far' | 'skew'
export interface Plan {
  shots: Shot[]
  heading: number            // aircraft heading: up the slope
  gimbalPitch: number
  /** the highest and the lowest shot, above the take-off point */
  height: number; heightMin: number
  roofLevel: number
  /** the nearest the camera comes to the roof (to its highest point in a flat plan) */
  clearance: number
  travel: number
  frame: [number, number]    // metres along the eave × up the slope (along the roof's surface)
  mmPerPx: number
  rows: number; cols: number
  lengthM: number; seconds: number
  face: [XYZ, XYZ, XYZ, XYZ]
  /** the face on the ground plan: v of the eave and of the ridge, and their heights above the take-off point */
  eave: { v: number; height: number }; ridge: { v: number; height: number }
  /** the pitch the photo itself suggests if the face is a rectangle (the ridge looks longer when it is nearer), or null */
  pitchSeen: number | null
  /** tile mode: the course lines on the roof (bottom edge of each course), and how many courses are whole in a photo */
  courses: Array<[XYZ, XYZ]>
  tiles: { courses: number; whole: number; step: number; overlap: number } | null
  /** the direction up the slope (the heading too, unless the route has one heading for all faces) */
  up: number
  /** how far the reference photo turned the heading from what the corners gave (null: no lock, or it was too far off) */
  lockTurn: number | null
  manualYaw: boolean
  blocks: Block[]; warns: Warn[]
}

/** What the route file needs of a plan: the roof plan has it, and so does the wall plan (lib/facadeRoute.ts). */
export interface WpShot {
  at: XY; height: number; row: number
  /** this point's own gimbal pitch, and further pitches photographed from the same point after it */
  pitch?: number; more?: number[]
  /** this point's own heading (several roof faces in one route), else the plan's */
  heading?: number
  /** a point the aircraft only passes through: no photo, no gimbal, no zoom */
  transit?: boolean
  /** the photo's file suffix, kept when a route is rebuilt (a retake keeps the names of the first flight) */
  tag?: string
}
export interface WpPlan { shots: WpShot[]; heading: number; gimbalPitch: number; height: number; travel: number; lengthM: number; seconds: number; manualYaw: boolean }

const sub = (a: XY, b: XY): XY => [a[0] - b[0], a[1] - b[1]]
const add = (a: XY, b: XY, k = 1): XY => [a[0] + b[0] * k, a[1] + b[1] * k]
const dot = (a: XY, b: XY) => a[0] * b[0] + a[1] * b[1]
const cross = (a: XY, b: XY) => a[0] * b[1] - a[1] * b[0]

/** centres of frames of `size` covering min..max with the overlap and the margin */
export function centres(min: number, max: number, size: number, overlap = OVERLAP): number[] {
  const L = max - min + 2 * MARGIN * size
  const n = Math.max(1, Math.ceil((L - size) / (size * (1 - overlap)) - 1e-9) + 1)
  if (n === 1) return [(min + max) / 2]
  const step = (L - size) / (n - 1), first = min - MARGIN * size + size / 2
  return Array.from({ length: n }, (_, i) => first + i * step)
}
function inQuad(q: XY[], p: XY) { let s = 0; for (let i = 0; i < 4; i++) { const c = cross(sub(q[(i + 1) % 4]!, q[i]!), sub(p, q[i]!)); if (c === 0) continue; if (s === 0) s = Math.sign(c); else if (Math.sign(c) !== s) return false } return true }
function segs(a: XY, b: XY, c: XY, d: XY) { const o = (p: XY, q: XY, r: XY) => Math.sign(cross(sub(q, p), sub(r, p))); return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b) }
function touches(q: XY[], r: XY[]) {
  if (q.some((p) => inQuad(r, p)) || r.some((p) => inQuad(q, p))) return true
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if (segs(q[i]!, q[(i + 1) % 4]!, r[j]!, r[(j + 1) % 4]!)) return true
  return false
}

export const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

/**
 * The four corners on the roof. The eave gives the direction along the roof (u); up the slope (v) is square to it.
 * With a pitch the roof is a plane through the laser spot rising along v, and since v comes from the corners and the
 * corners from the plane, it is settled in a few rounds.
 */
function layFace(cam: Camera, corners: Px[], pitch: number): { g: [XY, XY, XY, XY]; u: XY; v: XY; spot: XY } | 'corners' | 'order' {
  const spot = toGround(cam, [cam.width / 2, cam.height / 2])
  if (!spot) return 'corners'
  let slope: Slope = FLAT, out: { g: [XY, XY, XY, XY]; u: XY; v: XY; spot: XY } | null = null
  for (let round = 0; round < (pitch > 0 ? 5 : 1); round++) {
    const g = corners.map((p) => toGround(cam, p, slope))
    if (g.some((p) => !p)) return 'corners'
    const [el, er, rr, rl] = g as [XY, XY, XY, XY]
    const eave = sub(er, el), len = Math.hypot(eave[0], eave[1])
    if (len < 0.3) return 'corners'
    const u: XY = [eave[0] / len, eave[1] / len]
    let v: XY = [-u[1], u[0]]
    if (dot(v, add(sub(rl, el), sub(rr, er))) < 0) v = [-v[0], -v[1]]
    out = { g: [el, er, rr, rl], u, v, spot }
    const k = Math.tan(rad(pitch))
    slope = { at: spot, rise: [v[0] * k, v[1] * k] }
  }
  const { g: [el, er, rr, rl], u, v } = out!
  // Seen from the eave looking up the slope, "right" is to the right: with the corners in the asked order the eave
  // runs left → right. Marked the other way round (ridge first, or mirrored) the aircraft would face down the slope.
  if (cross(u, v) <= 0) return 'order'
  // both ridge corners must lie up the slope, the ridge must run the same way as the eave, and the face must not fold
  const turn = [el, er, rr, rl].map((p, i, q) => Math.sign(cross(sub(q[(i + 1) % 4]!, p), sub(q[(i + 2) % 4]!, q[(i + 1) % 4]!))))
  if (dot(sub(rl, el), v) <= 0.2 || dot(sub(rr, er), v) <= 0.2 || dot(sub(rr, rl), u) <= 0 || !turn.every((x) => x === turn[0] && x !== 0)) return 'order'
  return out!
}

/**
 * The pitch at which the ridge comes out as long as the eave: what the photo itself says about the slope, if the face
 * is a rectangle. Null when the face is not one (a hip face narrows to the ridge) or the photo cannot tell.
 */
export function pitchSeen(cam: Camera, corners: Px[]): number | null {
  if (corners.length !== 4) return null
  const diff = (pitch: number) => {
    const f = layFace(cam, corners, pitch)
    if (typeof f === 'string') return null
    return Math.hypot(...sub(f.g[2], f.g[3])) - Math.hypot(...sub(f.g[1], f.g[0]))
  }
  const d0 = diff(0)
  if (d0 == null || d0 <= 0.02) return null       // the ridge is not longer than the eave: nothing to read
  let lo = 0, hi = 60
  const dh = diff(hi)
  if (dh == null || dh > 0) return null
  for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2, d = diff(mid); if (d == null) return null; if (d > 0) lo = mid; else hi = mid }
  return Math.round((lo + hi) / 2)
}

/**
 * The plan for one roof face. `corners` are pixels on the overview photo in the order eave left, eave right,
 * ridge right, ridge left. `now` is the day the route is made (the photo must be from the same flight day).
 */
export function planRoof(m: PhotoMeta, corners: Px[], s: Settings, now: Date = new Date()): Plan {
  const blocks: Block[] = [], warns: Warn[] = []
  const level = roofLevel(m)
  if (m.lrfAbsAlt == null || !m.lrfOk) blocks.push('no-laser')
  if (m.relAlt == null) blocks.push('no-rel-alt')
  if (m.lat == null || m.lon == null) blocks.push('no-position')
  const cam = cameraOf(m)
  if (!cam && !blocks.length) blocks.push('no-camera')
  if (m.rtkFlag !== 50) warns.push('no-rtk')
  const tilt0 = photoTilt(m)
  if (tilt0 != null && tilt0 > MAX_TILT_WARN) warns.push('tilted')
  if (m.imageSource && m.imageSource !== 'WideCamera') warns.push('not-wide')
  const taken = m.takenAt ? new Date(m.takenAt) : null
  if (!taken || Number.isNaN(taken.getTime()) || !sameDay(taken, now)) warns.push('other-day')

  const lens = LENSES.find((l) => l.key === s.lens)!
  const pitch = s.pitch == null ? 0 : Math.min(MAX_PITCH, Math.max(0, s.pitch))
  // one heading for all faces: the gimbal cannot tilt backwards or sideways, so every face is seen straight down
  const fixed = s.heading != null
  const tilt = fixed ? 0 : lens.key === 'ir' ? Math.min(IR_MAX_TILT, s.tilt) : s.tilt
  const t = rad(tilt), th = rad(pitch)
  const aspect = lens.px[1] / lens.px[0], wEq = DIAG_35 / Math.hypot(1, aspect)
  // the frame on the roof's surface: along the eave, and up the slope (longer when the view is not square to the roof)
  const fW = (s.distance * wEq) / lens.focal35, fH = fW * aspect
  let fw = fW, fh = fH / Math.cos(th - t)
  let fv = fh * Math.cos(th)                         // the same, measured on the ground plan
  const above = s.distance * Math.cos(t)             // camera above the spot it looks at
  // nearest to the roof: square to the surface with a pitch; down to the highest point in a flat plan
  const clearance = s.pitch == null ? above - s.topAbove : s.distance * Math.cos(th - t)
  if (clearance < MIN_CLEARANCE - 1e-9) blocks.push('clearance')
  if (lens.key === 'ir' && (fW / lens.px[0]) * 100 > IR_GSD_MAX_CM + 1e-9) blocks.push('gsd')
  const base = level?.level ?? 0

  const empty = (): Plan => {
    const height = base + above, travel = s.travel ?? Math.ceil(height + TRAVEL_DEFAULT)
    if (travel < height + MIN_TRAVEL_ABOVE - 1e-9 && !blocks.includes('travel')) blocks.push('travel')
    return { shots: [], heading: 0, gimbalPitch: -90 + tilt, height, heightMin: height, roofLevel: base, clearance, travel, frame: [fw, fh], mmPerPx: (fW / lens.px[0]) * 1000,
      rows: 0, cols: 0, lengthM: 0, seconds: 0, up: 0, face: [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]], eave: { v: 0, height: base }, ridge: { v: 0, height: base }, pitchSeen: null, courses: [], tiles: null, lockTurn: null, manualYaw: s.manualYaw, blocks, warns }
  }
  if (!cam || corners.length !== 4) { if (cam && corners.length !== 4) blocks.push('corners'); return empty() }
  const face = layFace(cam, corners, pitch)
  if (typeof face === 'string') { blocks.push(face); return empty() }
  const { g: [el, er, rr, rl], u: u0, v: v0, spot } = face
  // the roof itself rises along the corners' v; the grid and the aircraft can be turned by the trim
  const sl: Slope = pitch > 0 ? { at: spot, rise: [v0[0] * Math.tan(th), v0[1] * Math.tan(th)] } : FLAT
  let lockTurn: number | null = null
  if (s.lock != null) {
    const d = ((((s.lock - deg(Math.atan2(v0[0], v0[1]))) % 90) + 135) % 90) - 45     // the nearest of the four line directions
    if (Math.abs(d) <= MAX_TRIM) lockTurn = d; else warns.push('lock-far')
  }
  const tr = rad((lockTurn ?? 0) + Math.max(-MAX_TRIM, Math.min(MAX_TRIM, s.trim || 0)))
  const cw = (a: XY): XY => [a[0] * Math.cos(tr) + a[1] * Math.sin(tr), -a[0] * Math.sin(tr) + a[1] * Math.cos(tr)]
  const u = cw(u0), v = cw(v0)
  const up = norm180(deg(Math.atan2(v[0], v[1])))
  if (fixed) {
    // the aircraft faces the route's heading: on this face that is some quarter turn from up the slope
    const rel = norm180(s.heading! - up), quarter = Math.round(rel / 90)
    if (Math.abs(rel - 90 * quarter) > MAX_TRIM) warns.push('skew')
    if (quarter % 2 !== 0) { fw = fH; fh = fW / Math.cos(th); fv = fh * Math.cos(th) }   // the frame lies the other way on the face
  }
  const z = (p: XY) => heightOn(sl, p)
  const xyz = (p: XY): XYZ => [p[0], p[1], z(p)]

  const uv = (p: XY): XY => [dot(sub(p, el), u), dot(sub(p, el), v)]
  const q = [el, er, rr, rl].map(uv)
  const vMin = Math.min(...q.map((p) => p[1])), vMax = Math.max(...q.map((p) => p[1]))
  // how much neighbouring frames overlap, along the eave and up the slope
  const need = lens.key === 'ir' && s.module ? s.module + MODULE_MARGIN : 0
  const lap = (size: number) => { const o = Math.max(lens.key === 'ir' ? IR_OVERLAP : OVERLAP, need / size); if (o > MAX_OVERLAP + 1e-9 && !blocks.includes('small')) blocks.push('small'); return Math.min(MAX_OVERLAP, o) }
  const lapU = lap(fw), lapV = lap(fh)
  const us = centres(Math.min(...q.map((p) => p[0])), Math.max(...q.map((p) => p[0])), fw, lapU)
  // rows up the slope: centres of frames (on the plan). In tile mode they step by whole courses from the eave, and two
  // rows overlap by one course plus the placing error twice, so every course is whole in some photo.
  const cs = Math.cos(th)
  let vs: number[]
  let tileInfo: { step: number; overlap: number } | null = null
  if (s.tiles) {
    const sp = s.tiles.spacing, need = sp + 2 * PLACE_ERR
    const step = Math.floor((fh - need) / sp + 1e-9) * sp
    const S = (vMax - vMin) / cs
    if (step < sp - 1e-9) { blocks.push('tile-close'); vs = [] }
    else {
      const n = Math.max(1, Math.ceil((S + 2 * TILE_MARGIN - fh) / step - 1e-9) + 1)
      vs = Array.from({ length: n }, (_, r) => vMin + (-TILE_MARGIN + fh / 2 + r * step) * cs)
      tileInfo = { step, overlap: fh - step }
    }
  } else vs = centres(vMin, vMax, fv, lapV)
  const world = (a: number, b: number): XY => add(add(el, u, a), v, b)
  const shots: Shot[] = []
  const hit = (a: number, b: number) => touches(q, [[a - fw / 2, b - fv / 2], [a + fw / 2, b - fv / 2], [a + fw / 2, b + fv / 2], [a - fw / 2, b + fv / 2]])
  const bySlope = s.lines === 'slope' && !s.tiles
  // the lines flown: rows along the eave, one above the other; or lines up and down the slope, one beside the other
  const lines = bySlope ? us.map((a) => vs.filter((b) => hit(a, b)).map((b) => ({ a, b }))) : vs.map((b) => us.filter((a) => hit(a, b)).map((a) => ({ a, b })))
  lines.filter((l) => l.length).forEach((line, row) => {
    if (shots.length) {   // start each line at the end nearest to where the last one stopped
      const last = shots[shots.length - 1]!.target
      const d = (c: { a: number; b: number }) => Math.hypot(...sub(world(c.a, c.b), [last[0], last[1]]))
      if (d(line[line.length - 1]!) < d(line[0]!)) line.reverse()
    }
    for (const { a, b } of line) {
      const target = world(a, b), back = s.distance * Math.sin(t)
      shots.push({ target: xyz(target), at: add(target, v, -back), height: base + z(target) + above, row, col: bySlope ? vs.indexOf(b) : us.indexOf(a), v: b, vAt: b - back,
        frame: [xyz(world(a - fw / 2, b + fv / 2)), xyz(world(a + fw / 2, b + fv / 2)), xyz(world(a + fw / 2, b - fv / 2)), xyz(world(a - fw / 2, b - fv / 2))] })
    }
  })
  if (!shots.length && !blocks.includes('tile-close')) blocks.push('empty')
  if (shots.length > MAX_POINTS) warns.push('many')
  const hs = shots.map((x) => x.height)
  const height = shots.length ? Math.max(...hs) : base + above, heightMin = shots.length ? Math.min(...hs) : height
  const travel = s.travel ?? Math.ceil(height + TRAVEL_DEFAULT)
  if (travel < height + MIN_TRAVEL_ABOVE - 1e-9) blocks.push('travel')
  // the course lines, and how many courses lie whole (with the placing error) inside some row's frame
  const courses: Array<[XYZ, XYZ]> = []
  let tiles: Plan['tiles'] = null
  if (s.tiles && tileInfo) {
    const sp = s.tiles.spacing, S = (vMax - vMin) / cs
    const uMin = Math.min(...q.map((p) => p[0])), uMax = Math.max(...q.map((p) => p[0]))
    const N = Math.max(1, Math.ceil((S - s.tiles.length) / sp - 1e-9) + 1)
    let whole = 0
    for (let k = 0; k < N; k++) {
      const b = vMin + k * sp * cs
      courses.push([xyz(world(uMin, b)), xyz(world(uMax, b))])
      const lo = k * sp, hi = k === N - 1 ? Math.min(S, lo + s.tiles.length) : lo + sp
      if (vs.some((c) => { const mid = (c - vMin) / cs; return lo - PLACE_ERR >= mid - fh / 2 - 1e-9 && hi + PLACE_ERR <= mid + fh / 2 + 1e-9 })) whole++
    }
    tiles = { courses: N, whole, ...tileInfo }
  }
  const seen = pitchSeen(cam, corners)
  if (s.pitch != null && seen != null && Math.abs(seen - pitch) > PITCH_DOUBT) warns.push('pitch-doubt')
  const lengthM = shots.slice(1).reduce((sum, x, i) => sum + Math.hypot(x.at[0] - shots[i]!.at[0], x.at[1] - shots[i]!.at[1], x.height - shots[i]!.height), 0)
  return {
    shots, heading: fixed ? norm180(s.heading!) : up, up, gimbalPitch: -90 + tilt, height, heightMin, roofLevel: base, clearance, travel,
    frame: [fw, fh], mmPerPx: (fW / lens.px[0]) * 1000, rows: bySlope ? us.length : vs.length, cols: bySlope ? vs.length : us.length,
    lengthM, seconds: Math.round(lengthM / SPEED + shots.length * (HOVER_S + 5) + (s.manualYaw ? MANUAL_WAIT_S : 0)), face: [xyz(el), xyz(er), xyz(rr), xyz(rl)],
    eave: { v: vMin, height: base + Math.min(z(el), z(er)) }, ridge: { v: vMax, height: base + Math.max(z(rr), z(rl)) + (s.pitch == null ? s.topAbove : 0) },
    pitchSeen: seen, courses, tiles, lockTurn, manualYaw: s.manualYaw, blocks, warns,
  }
}

// ---- time, batteries, several faces ----------------------------------------------------------------------------------
/** length and seconds of a route: every leg at SPEED; at every photo a hover, the photo and settling; the by-hand wait */
export function routeTime(shots: WpShot[], manualYaw = false): { lengthM: number; seconds: number } {
  let lengthM = 0, seconds = manualYaw && shots.length ? MANUAL_WAIT_S : 0
  shots.forEach((x, i) => {
    if (i > 0) { const p = shots[i - 1]!, d = Math.hypot(x.at[0] - p.at[0], x.at[1] - p.at[1], x.height - p.height); lengthM += d; seconds += d / SPEED }
    if (!x.transit) seconds += (1 + (x.more?.length ?? 0)) * (HOVER_S + 5)
  })
  return { lengthM, seconds: Math.round(seconds) }
}

/**
 * The route cut into files: each at most MAX_POINTS points and, with a battery time, short enough that the route plus
 * BATTERY_ALLOW (up, out, back, down) fits in it. Returns [first, end) of each file. A file never ends on a point the
 * aircraft only passes through when the next one could take it, and never starts with one that leads nowhere.
 */
export function splitRoute(shots: WpShot[], battery: number | null, manualYaw = false): Array<[number, number]> {
  if (!shots.length) return []
  const greedy = (budget: number) => {
    const parts: Array<[number, number]> = []
    let from = 0
    for (let i = 1; i <= shots.length; i++) {
      const over = i < shots.length && (i - from >= MAX_POINTS || routeTime(shots.slice(from, i + 1), manualYaw).seconds > budget)
      if (i === shots.length || over) {
        let end = i
        // don't leave a file ending in the climb out of a face: give those points to the next file
        while (end - 1 > from && shots[end - 1]!.transit && end < shots.length) end--
        parts.push([from, end]); from = end; i = end
      }
    }
    return parts
  }
  const limit = battery == null ? Infinity : Math.max(60, battery * 60 - BATTERY_ALLOW)
  const first = greedy(limit)
  if (first.length < 2 || battery == null) return first
  // as many files as needed, but even: the smallest budget that still needs no more files
  const total = routeTime(shots, manualYaw).seconds
  for (let b = total / first.length; b < limit; b *= 1.02) { const even = greedy(b); if (even.length <= first.length) return even }
  return first
}

export interface RouteShot extends WpShot { face: number; shot: number }   // shot −1: passing between faces
/** several faces of one roof flown in one route, from one overview photo */
export interface RoofRoute extends WpPlan {
  faces: Plan[]
  shots: RouteShot[]
  photos: number
  heightMin: number
  parts: Array<[number, number]>
  /** seconds of each file */
  partSeconds: number[]
  blocks: Block[]; warns: Warn[]
}

/**
 * The faces planned with the same settings, one after another: each keeps its own heading and gimbal pitch. Between
 * two faces the aircraft climbs to the travel height, crosses there, and comes down onto the next face, so it never
 * cuts across a ridge. The travel height is shared: the highest point of all the faces + TRAVEL_DEFAULT unless set.
 * Flying by hand is for one face only (one heading).
 */
export function planRoofs(m: PhotoMeta, faces: Px[][], s: Settings, now: Date = new Date()): RoofRoute {
  const list = faces.length ? faces.slice(0, MAX_FACES) : [[]]
  const manualYaw = s.manualYaw && list.length === 1 && s.fix == null
  // one heading for the route: so many quarter turns from the first face's up-slope direction
  const heading = s.fix == null ? null : norm180(planRoof(m, list[0]!, { ...s, heading: null, travel: null }, now).up + 90 * s.fix)
  s = { ...s, heading }
  const first = list.map((c) => planRoof(m, c, { ...s, manualYaw, travel: null }, now))
  const top = Math.max(...first.map((p) => p.height))
  const travel = s.travel ?? Math.ceil(top + TRAVEL_DEFAULT)
  const plans = list.map((c) => planRoof(m, c, { ...s, manualYaw, travel }, now))
  const blocks = [...new Set(plans.flatMap((p) => p.blocks))]
  const warns = [...new Set(plans.flatMap((p) => p.warns))].filter((w) => w !== 'many')
  const shots: RouteShot[] = []
  plans.forEach((p, f) => {
    if (!p.shots.length) return
    const at = (x: Shot): RouteShot => ({ at: x.at, height: x.height, row: x.row, heading: p.heading, pitch: p.gimbalPitch, face: f, shot: -1 })
    if (shots.length) {
      const last = shots[shots.length - 1]!
      shots.push({ ...last, height: travel, transit: true, face: last.face, shot: -1, tag: undefined, more: undefined })
      shots.push({ ...at(p.shots[0]!), height: travel, transit: true })
    }
    p.shots.forEach((x, j) => {
      const tag = list.length > 1 ? `F${f + 1}R${String(x.row + 1).padStart(2, '0')}P${String(j + 1).padStart(3, '0')}` : undefined
      shots.push({ ...at(x), shot: j, tag })
    })
  })
  const hs = shots.filter((x) => !x.transit).map((x) => x.height)
  const height = hs.length ? Math.max(...hs) : top, heightMin = hs.length ? Math.min(...hs) : top
  if (travel < height + MIN_TRAVEL_ABOVE - 1e-9 && !blocks.includes('travel')) blocks.push('travel')
  const parts = splitRoute(shots, s.battery, manualYaw)
  const { lengthM, seconds } = routeTime(shots, manualYaw)
  return {
    faces: plans, shots, photos: shots.filter((x) => !x.transit).length, heading: plans[0]!.heading, gimbalPitch: plans[0]!.gimbalPitch,
    height, heightMin, travel, lengthM, seconds, manualYaw, parts,
    partSeconds: parts.map(([a, b]) => routeTime(shots.slice(a, b), manualYaw).seconds), blocks, warns,
  }
}

/** The route as .kmz files, one per part. Refuses a blocked route. */
export function roofRouteKmz(r: RoofRoute, s: Settings, m: PhotoMeta, created = Date.now()): Uint8Array[] {
  if (r.blocks.length || !r.photos || m.lat == null || m.lon == null) throw new Error(`blocked: ${r.blocks.join(', ') || 'empty'}`)
  const lens = LENSES.find((l) => l.key === s.lens)!
  return r.parts.map(([a, b]) => {
    const shots = r.shots.slice(a, b)
    return routeKmz({ ...r, shots, ...routeTime(shots, r.manualYaw) }, lens, m.lat!, m.lon!, created)
  })
}

// ---- where on earth -------------------------------------------------------------------------------------------------
/** metres east / north of a WGS84 position → [lon, lat] (good to millimetres over a roof) */
export function toLonLat(lat0: number, lon0: number, p: XY): [number, number] {
  const a = 6378137, e2 = 0.00669437999014, sin = Math.sin(rad(lat0)), w = Math.sqrt(1 - e2 * sin * sin)
  const north = (a * (1 - e2)) / (w * w * w), east = (a / w) * Math.cos(rad(lat0))
  return [lon0 + deg(p[0] / east), lat0 + deg(p[1] / north)]
}

// ---- DJI WPML -------------------------------------------------------------------------------------------------------
/*
 * Written the way DJI Pilot 2 itself writes a waypoint route for the Matrice 4T: element for element after a route
 * made and exported on the remote (Waypoint1.kmz, 11 Dec 2026 — gimbal, zoom 168, hover, photo). From that file:
 * namespace wpmz/1.0.6, droneEnumValue 99 / sub 1, payloadEnumValue 89; the zoom is the 35 mm equivalent focal
 * length with isUseFocalFactor 0; Pilot 2 adds an area focus before each photo in waylines.wpml; the photo's lens
 * comes from the route's imageFormat ("visable" — DJI's spelling — is the visible camera at the zoom then set);
 * the return height is not in the file (it is the aircraft's own RTH setting).
 * Importing our file into Pilot 2 and flying it is still to be tried: see docs/roof-route.md.
 */
export const DRONE = { enum: 99, sub: 1, payload: 89 }
export const IMAGE_FORMAT = 'visable'
const n = (x: number, d = 2) => x.toFixed(d).replace(/\.?0+$/, '') || '0'

function mission(p: WpPlan) {
  return `    <wpml:missionConfig>
      <wpml:flyToWaylineMode>safely</wpml:flyToWaylineMode>
      <wpml:finishAction>goHome</wpml:finishAction>
      <wpml:exitOnRCLost>executeLostAction</wpml:exitOnRCLost>
      <wpml:executeRCLostAction>goBack</wpml:executeRCLostAction>
      <wpml:takeOffSecurityHeight>${n(p.travel)}</wpml:takeOffSecurityHeight>
      <wpml:globalTransitionalSpeed>${n(TRANSIT_SPEED)}</wpml:globalTransitionalSpeed>
      <wpml:droneInfo>
        <wpml:droneEnumValue>${DRONE.enum}</wpml:droneEnumValue>
        <wpml:droneSubEnumValue>${DRONE.sub}</wpml:droneSubEnumValue>
      </wpml:droneInfo>
      <wpml:waylineAvoidLimitAreaMode>0</wpml:waylineAvoidLimitAreaMode>
      <wpml:payloadInfo>
        <wpml:payloadEnumValue>${DRONE.payload}</wpml:payloadEnumValue>
        <wpml:payloadSubEnumValue>0</wpml:payloadSubEnumValue>
        <wpml:payloadPositionIndex>0</wpml:payloadPositionIndex>
      </wpml:payloadInfo>
    </wpml:missionConfig>`
}
const point = (lat: number, lon: number, s: WpShot) => { const [x, y] = toLonLat(lat, lon, s.at); return `        <Point>
          <coordinates>
            ${x.toFixed(9)},${y.toFixed(9)}
          </coordinates>
        </Point>` }
/**
 * At every point, in this order: turn the gimbal, zoom, hold still, (focus,) take the photo. `executed` is the form
 * of waylines.wpml: numbered actions, the focus Pilot 2 adds, and the lens written out on the photo.
 */
function actions(p: WpPlan, lens: Lens, i: number, executed: boolean) {
  let id = 0
  const act = (func: string, body: string) => `          <wpml:action>
            <wpml:actionId>${executed ? id++ : 0}</wpml:actionId>
            <wpml:actionActuatorFunc>${func}</wpml:actionActuatorFunc>
            <wpml:actionActuatorFuncParam>
${body.split('\n').map((l) => `              ${l}`).join('\n')}
            </wpml:actionActuatorFuncParam>
          </wpml:action>`
  const wait = p.manualYaw && i === 0, shot = p.shots[i]!
  if (shot.transit) return ''
  const gimbal = (pitch: number) => act('gimbalRotate', `<wpml:gimbalRotateMode>absoluteAngle</wpml:gimbalRotateMode>
<wpml:gimbalPitchRotateEnable>1</wpml:gimbalPitchRotateEnable>
<wpml:gimbalPitchRotateAngle>${n(pitch, 1)}</wpml:gimbalPitchRotateAngle>
<wpml:gimbalRollRotateEnable>0</wpml:gimbalRollRotateEnable>
<wpml:gimbalRollRotateAngle>0</wpml:gimbalRollRotateAngle>
<wpml:gimbalYawRotateEnable>0</wpml:gimbalYawRotateEnable>
<wpml:gimbalYawRotateAngle>0</wpml:gimbalYawRotateAngle>
<wpml:gimbalRotateTimeEnable>0</wpml:gimbalRotateTimeEnable>
<wpml:gimbalRotateTime>0</wpml:gimbalRotateTime>
<wpml:payloadPositionIndex>0</wpml:payloadPositionIndex>`)
  const hover = (sec: number) => act('hover', `<wpml:hoverTime>${n(sec, 1)}</wpml:hoverTime>`)
  const focus = () => act('focus', `<wpml:focusX>0.25</wpml:focusX>
<wpml:focusY>0.25</wpml:focusY>
<wpml:focusRegionWidth>0.5</wpml:focusRegionWidth>
<wpml:focusRegionHeight>0.5</wpml:focusRegionHeight>
<wpml:isPointFocus>0</wpml:isPointFocus>
<wpml:isInfiniteFocus>0</wpml:isInfiniteFocus>
<wpml:payloadPositionIndex>0</wpml:payloadPositionIndex>
<wpml:isCalibrationFocus>0</wpml:isCalibrationFocus>`)
  const photo = (tag: string) => act('takePhoto', `<wpml:fileSuffix>${shot.tag ?? `R${String(shot.row + 1).padStart(2, '0')}P${String(i + 1).padStart(3, '0')}`}${tag}</wpml:fileSuffix>
<wpml:payloadPositionIndex>0</wpml:payloadPositionIndex>
<wpml:useGlobalPayloadLensIndex>1</wpml:useGlobalPayloadLensIndex>${executed ? `\n<wpml:payloadLensIndex>${lens.format ?? IMAGE_FORMAT}</wpml:payloadLensIndex>` : ''}`)
  const list = [
    // by hand: turn to the planned heading once, here; the pilot then turns it exactly during the wait
    ...(wait ? [act('rotateYaw', `<wpml:aircraftHeading>${n(shot.heading ?? p.heading, 1)}</wpml:aircraftHeading>
<wpml:aircraftPathMode>${(shot.heading ?? p.heading) >= 0 ? 'clockwise' : 'counterClockwise'}</wpml:aircraftPathMode>`)] : []),
    gimbal(shot.pitch ?? p.gimbalPitch),
    act('zoom', `<wpml:focalLength>${lens.zoom ?? lens.focal35}</wpml:focalLength>
<wpml:isUseFocalFactor>0</wpml:isUseFocalFactor>
<wpml:payloadPositionIndex>0</wpml:payloadPositionIndex>`),
    hover(wait ? MANUAL_WAIT_S : HOVER_S),
    ...(executed ? [focus()] : []),
    photo(''),
    // the same point again with the gimbal at another pitch: turn, settle, (focus,) photo
    ...(shot.more ?? []).flatMap((pitch, k) => [gimbal(pitch), hover(HOVER_S), ...(executed ? [focus()] : []), photo(String.fromCharCode(98 + k))]),
  ]
  return `        <wpml:actionGroup>
          <wpml:actionGroupId>${i}</wpml:actionGroupId>
          <wpml:actionGroupStartIndex>${i}</wpml:actionGroupStartIndex>
          <wpml:actionGroupEndIndex>${i}</wpml:actionGroupEndIndex>
          <wpml:actionGroupMode>sequence</wpml:actionGroupMode>
          <wpml:actionTrigger>
            <wpml:actionTriggerType>reachPoint</wpml:actionTriggerType>
          </wpml:actionTrigger>
${list.join('\n')}
        </wpml:actionGroup>`
}
const HEAD = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2" xmlns:wpml="http://www.dji.com/wpmz/1.0.6">
  <Document>`

export function waylinesWpml(p: WpPlan, lens: Lens, lat: number, lon: number): string {
  const marks = p.shots.map((s, i) => `      <Placemark>
${point(lat, lon, s)}
        <wpml:index>${i}</wpml:index>
        <wpml:executeHeight>${n(s.height)}</wpml:executeHeight>
        <wpml:waypointSpeed>${n(SPEED)}</wpml:waypointSpeed>
        <wpml:waypointHeadingParam>
          <wpml:waypointHeadingMode>${p.manualYaw ? 'manually' : 'smoothTransition'}</wpml:waypointHeadingMode>
          <wpml:waypointHeadingAngle>${n(s.heading ?? p.heading, 1)}</wpml:waypointHeadingAngle>
          <wpml:waypointPoiPoint>0.000000,0.000000,0.000000</wpml:waypointPoiPoint>
          <wpml:waypointHeadingAngleEnable>${p.manualYaw ? 0 : 1}</wpml:waypointHeadingAngleEnable>
          <wpml:waypointHeadingPathMode>followBadArc</wpml:waypointHeadingPathMode>
          <wpml:waypointHeadingPoiIndex>0</wpml:waypointHeadingPoiIndex>
        </wpml:waypointHeadingParam>
        <wpml:waypointTurnParam>
          <wpml:waypointTurnMode>toPointAndStopWithDiscontinuityCurvature</wpml:waypointTurnMode>
          <wpml:waypointTurnDampingDist>0</wpml:waypointTurnDampingDist>
        </wpml:waypointTurnParam>
        <wpml:useStraightLine>0</wpml:useStraightLine>
${actions(p, lens, i, true)}
        <wpml:waypointGimbalHeadingParam>
          <wpml:waypointGimbalPitchAngle>0</wpml:waypointGimbalPitchAngle>
          <wpml:waypointGimbalYawAngle>0</wpml:waypointGimbalYawAngle>
        </wpml:waypointGimbalHeadingParam>
        <wpml:isRisky>0</wpml:isRisky>
        <wpml:waypointWorkType>0</wpml:waypointWorkType>
      </Placemark>`).join('\n')
  return `${HEAD}
${mission(p)}
    <Folder>
      <wpml:templateId>0</wpml:templateId>
      <wpml:executeHeightMode>relativeToStartPoint</wpml:executeHeightMode>
      <wpml:waylineId>0</wpml:waylineId>
      <wpml:distance>${n(p.lengthM, 2)}</wpml:distance>
      <wpml:duration>${p.seconds}</wpml:duration>
      <wpml:autoFlightSpeed>${n(SPEED)}</wpml:autoFlightSpeed>
      <wpml:realTimeFollowSurfaceByFov>0</wpml:realTimeFollowSurfaceByFov>
${marks}
    </Folder>
  </Document>
</kml>
`
}

export function templateKml(p: WpPlan, lens: Lens, lat: number, lon: number, created: number): string {
  const marks = p.shots.map((s, i) => `      <Placemark>
${point(lat, lon, s)}
        <wpml:index>${i}</wpml:index>
        <wpml:ellipsoidHeight>${n(s.height)}</wpml:ellipsoidHeight>
        <wpml:height>${n(s.height)}</wpml:height>
        <wpml:waypointHeadingParam>
          <wpml:waypointHeadingMode>${p.manualYaw ? 'manually' : 'smoothTransition'}</wpml:waypointHeadingMode>
          <wpml:waypointHeadingAngle>${n(s.heading ?? p.heading, 1)}</wpml:waypointHeadingAngle>
          <wpml:waypointPoiPoint>0.000000,0.000000,0.000000</wpml:waypointPoiPoint>
          <wpml:waypointHeadingPathMode>followBadArc</wpml:waypointHeadingPathMode>
          <wpml:waypointHeadingPoiIndex>0</wpml:waypointHeadingPoiIndex>
        </wpml:waypointHeadingParam>
        <wpml:useGlobalHeight>${Math.abs(s.height - p.height) < 0.005 ? 1 : 0}</wpml:useGlobalHeight>
        <wpml:useGlobalSpeed>1</wpml:useGlobalSpeed>
        <wpml:useGlobalTurnParam>1</wpml:useGlobalTurnParam>
        <wpml:useStraightLine>0</wpml:useStraightLine>
${actions(p, lens, i, false)}
        <wpml:isRisky>0</wpml:isRisky>
      </Placemark>`).join('\n')
  return `${HEAD}
    <wpml:createTime>${created}</wpml:createTime>
    <wpml:updateTime>${created}</wpml:updateTime>
${mission(p)}
    <Folder>
      <wpml:templateType>waypoint</wpml:templateType>
      <wpml:templateId>0</wpml:templateId>
      <wpml:waylineCoordinateSysParam>
        <wpml:coordinateMode>WGS84</wpml:coordinateMode>
        <wpml:heightMode>relativeToStartPoint</wpml:heightMode>
        <wpml:positioningType>GPS</wpml:positioningType>
      </wpml:waylineCoordinateSysParam>
      <wpml:autoFlightSpeed>${n(SPEED)}</wpml:autoFlightSpeed>
      <wpml:globalHeight>${n(p.height)}</wpml:globalHeight>
      <wpml:caliFlightEnable>0</wpml:caliFlightEnable>
      <wpml:gimbalPitchMode>manual</wpml:gimbalPitchMode>
      <wpml:globalWaypointHeadingParam>
        <wpml:waypointHeadingMode>followWayline</wpml:waypointHeadingMode>
        <wpml:waypointHeadingAngle>0</wpml:waypointHeadingAngle>
        <wpml:waypointPoiPoint>0.000000,0.000000,0.000000</wpml:waypointPoiPoint>
        <wpml:waypointHeadingPoiIndex>0</wpml:waypointHeadingPoiIndex>
      </wpml:globalWaypointHeadingParam>
      <wpml:globalWaypointTurnMode>toPointAndStopWithDiscontinuityCurvature</wpml:globalWaypointTurnMode>
      <wpml:globalUseStraightLine>0</wpml:globalUseStraightLine>
${marks}
      <wpml:payloadParam>
        <wpml:payloadPositionIndex>0</wpml:payloadPositionIndex>
        <wpml:imageFormat>${lens.format ?? IMAGE_FORMAT}</wpml:imageFormat>
      </wpml:payloadParam>
    </Folder>
  </Document>
</kml>
`
}

/** any plan as a .kmz; `lat`, `lon` is where the plan's metres are counted from */
export function routeKmz(p: WpPlan, lens: Lens, lat: number, lon: number, created = Date.now()): Uint8Array {
  return zipSync({ 'wpmz/template.kml': strToU8(templateKml(p, lens, lat, lon, created)), 'wpmz/waylines.wpml': strToU8(waylinesWpml(p, lens, lat, lon)) }, { level: 6 })
}

/** The .kmz: a zip with wpmz/template.kml and wpmz/waylines.wpml, as Pilot 2 packs it. Refuses a blocked plan. */
export function roofKmz(p: Plan, s: Settings, m: PhotoMeta, created = Date.now()): Uint8Array {
  if (p.blocks.length || !p.shots.length || m.lat == null || m.lon == null) throw new Error(`blocked: ${p.blocks.join(', ') || 'empty'}`)
  const lens = LENSES.find((l) => l.key === s.lens)!
  return zipSync({ 'wpmz/template.kml': strToU8(templateKml(p, lens, m.lat, m.lon, created)), 'wpmz/waylines.wpml': strToU8(waylinesWpml(p, lens, m.lat, m.lon)) }, { level: 6 })
}
