import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { unzipSync, strFromU8 } from 'fflate'
import { parseXmp, readPhotoMeta, type PhotoMeta } from './photoMeta'
import { BATTERY_ALLOW, DEFAULTS, MIN_CLEARANCE, cameraOf, centres, norm180, photoHeading, planRoof, planRoofs, roofKmz, roofLevel, roofRouteKmz, routeTime, splitRoute, toGround, toLonLat, toPhoto, type Px } from './roofRoute'
import { readRouteKmz } from './flightCheck'

// DJI_20261116101143_0007_V.JPG — Matrice 4T, straight down, RTK fix, 5.4 m above the test panel (values from its XMP)
const XMP = `<x:xmpmeta><rdf:Description xmp:CreateDate="2026-11-16T10:11:43+07:00" tiff:Model="M4T" drone-dji:ImageSource="WideCamera" drone-dji:GpsStatus="RTK"
 drone-dji:GpsLatitude="+14.079327827" drone-dji:GpsLongitude="+100.598794476" drone-dji:AbsoluteAltitude="-20.815" drone-dji:RelativeAltitude="+6.220"
 drone-dji:GimbalRollDegree="+180.00" drone-dji:GimbalYawDegree="+1.80" drone-dji:GimbalPitchDegree="-90.00" drone-dji:FlightYawDegree="-178.30"
 drone-dji:RtkFlag="50" drone-dji:DroneModel="M4T" drone-dji:LRFStatus="Normal" drone-dji:LRFTargetDistance="5.420" drone-dji:LRFTargetAbsAlt="-26.200"></rdf:Description></x:xmpmeta>`
const meta = (over: Partial<PhotoMeta> = {}): PhotoMeta => ({ ...parseXmp(XMP), focal35: 24, width: 4032, height: 3024, ...over })
const DAY = new Date('2026-11-16T11:00:00+07:00')
// a face about 4 × 3 m around the photo centre, in the order eave left, eave right, ridge right, ridge left
const CORNERS: Px[] = [[1000, 2400], [3000, 2400], [3000, 800], [1000, 800]]

describe('the overview photo', () => {
  it('reads the M4T record', () => {
    const m = meta()
    expect(m).toMatchObject({ lat: 14.079327827, lon: 100.598794476, relAlt: 6.22, absAlt: -20.815, lrfAbsAlt: -26.2, lrfOk: true, rtkFlag: 50, gimbalRoll: 180, imageSource: 'WideCamera' })
  })
  it('puts the roof 0.835 m above take-off and the top of the photo at −178.2°', () => {
    expect(roofLevel(meta())!.level).toBeCloseTo(0.835, 3)
    expect(roofLevel(meta())!.cameraAbove).toBeCloseTo(5.385, 3)
    expect(photoHeading(meta())).toBeCloseTo(-178.2, 1)
  })
  it('reads the same from the real file, when it is here', async () => {
    const path = '/mnt/user-data/uploads/DroneAi/Sd-card-Rooftop/DJI_20261116101143_0007_V.JPG'
    if (!existsSync(path)) return
    const m = await readPhotoMeta(new Blob([readFileSync(path)]))
    expect(m).toMatchObject({ focal35: 24, width: 4032, height: 3024, rtkFlag: 50, lrfOk: true })
    expect(roofLevel(m)!.level).toBeCloseTo(0.835, 3)
    expect(photoHeading(m)).toBeCloseTo(-178.2, 1)
  })
  it('lays pixels on the roof level and back', () => {
    const cam = cameraOf(meta())!
    expect(toGround(cam, [2016, 1512])).toEqual([expect.closeTo(0, 6), expect.closeTo(0, 6)])
    // the top of the photo faces south (−178.2°): a pixel above the centre is south of the camera
    const top = toGround(cam, [2016, 0])!
    expect(top[1]).toBeLessThan(-1.5)
    expect(Math.abs(top[0])).toBeLessThan(0.1)
    // right in the photo is west when the top faces south
    expect(toGround(cam, [4032, 1512])![0]).toBeLessThan(-2)
    for (const p of CORNERS) { const back = toPhoto(cam, toGround(cam, p)!); expect(back[0]).toBeCloseTo(p[0], 5); expect(back[1]).toBeCloseTo(p[1], 5) }
    // a tilted camera too
    const tilted = cameraOf(meta({ gimbalPitch: -80, gimbalRoll: 0, gimbalYaw: 30 }))!
    for (const p of CORNERS) { const back = toPhoto(tilted, toGround(tilted, p)!); expect(back[0]).toBeCloseTo(p[0], 5); expect(back[1]).toBeCloseTo(p[1], 5) }
  })
  it('measures the ground as the frame size says (4032 px at 24 mm from 5.385 m ≈ 7.75 m wide)', () => {
    const cam = cameraOf(meta())!
    const w = Math.hypot(...(toGround(cam, [0, 1512])!.map((v, i) => v - toGround(cam, [4032, 1512])![i]!) as [number, number]))
    expect(w).toBeCloseTo((5.385 * 34.61) / 24, 1)
  })
})

describe('the plan', () => {
  it('covers frames with 20 % overlap and a 0.3 margin', () => {
    const c = centres(0, 10, 3)
    expect(c[0]! - 1.5).toBeCloseTo(-0.9, 6)
    expect(c[c.length - 1]! + 1.5).toBeCloseTo(10.9, 6)
    for (let i = 1; i < c.length; i++) expect(c[i]! - c[i - 1]!).toBeLessThanOrEqual(3 * 0.8 + 1e-9)
    expect(centres(0, 1, 3)).toEqual([0.5])
  })
  it('plans the test face with the telephoto lens from 15 m', () => {
    const p = planRoof(meta(), CORNERS, DEFAULTS, DAY)
    expect(p.blocks).toEqual([])
    expect(p.warns).toEqual([])
    expect(p.frame[0]).toBeCloseTo(3.09, 2)
    expect(p.frame[1]).toBeCloseTo(2.32, 2)
    expect(p.mmPerPx).toBeCloseTo(0.377, 2)
    expect(p.height).toBeCloseTo(15.835, 3)
    expect(p.clearance).toBe(15)
    expect(p.travel).toBe(21)
    expect(p.gimbalPitch).toBe(-90)
    // the eave is drawn at the bottom of a photo whose top faces south: up the slope is south, the eave runs east → west
    expect(Math.abs(p.heading)).toBeGreaterThan(176)
    expect(p.shots.length).toBe(p.rows * p.cols)
    expect(p.shots.length).toBeGreaterThanOrEqual(4)
    // rows go from the eave up to the ridge, and turn round at each end
    expect(p.shots[0]!.row).toBe(0)
    expect(p.shots[p.shots.length - 1]!.row).toBe(p.rows - 1)
    expect(p.shots[p.cols - 1]!.col).toBe(p.shots[p.cols]!.col)
    for (let i = 1; i < p.shots.length; i++) expect(p.shots[i]!.row).toBeGreaterThanOrEqual(p.shots[i - 1]!.row)
    expect(p.shots[p.shots.length - 1]!.target[1]).toBeLessThan(p.shots[0]!.target[1] - 1)   // the ridge is south of the eave
    // every corner of the face is inside some frame
    const cam = cameraOf(meta())!
    for (const c of CORNERS) {
      const g = toGround(cam, c)!
      expect(p.shots.some((s) => { const xs = s.frame.map((f) => f[0]), ys = s.frame.map((f) => f[1]); return g[0] >= Math.min(...xs) && g[0] <= Math.max(...xs) && g[1] >= Math.min(...ys) && g[1] <= Math.max(...ys) })).toBe(true)
    }
  })
  it('backs the aircraft down the slope when the gimbal is tilted, and keeps the view on the target', () => {
    const p = planRoof(meta(), CORNERS, { ...DEFAULTS, tilt: 30 }, DAY)
    const s = p.shots[0]!
    expect(p.gimbalPitch).toBe(-60)
    expect(p.height - p.roofLevel).toBeCloseTo(15 * Math.cos(Math.PI / 6), 6)
    expect(Math.hypot(s.target[0] - s.at[0], s.target[1] - s.at[1])).toBeCloseTo(7.5, 6)
    expect(s.at[1]).toBeGreaterThan(s.target[1])   // up the slope is south, so the aircraft stands to the north
  })
  it('never comes closer than 5 m to the highest point of the roof', () => {
    expect(planRoof(meta(), CORNERS, { ...DEFAULTS, distance: MIN_CLEARANCE - 0.5 }, DAY).blocks).toContain('clearance')
    expect(planRoof(meta(), CORNERS, { ...DEFAULTS, distance: 8, topAbove: 3.5 }, DAY).blocks).toContain('clearance')
    expect(planRoof(meta(), CORNERS, { ...DEFAULTS, distance: 8, topAbove: 3 }, DAY).blocks).toEqual([])
    expect(planRoof(meta(), CORNERS, { ...DEFAULTS, distance: 6, tilt: 45 }, DAY).blocks).toContain('clearance')
  })
  it('keeps the travel height 2 m above the route', () => {
    expect(planRoof(meta(), CORNERS, { ...DEFAULTS, travel: 17 }, DAY).blocks).toContain('travel')
    expect(planRoof(meta(), CORNERS, { ...DEFAULTS, travel: 18 }, DAY).blocks).toEqual([])
  })
  it('blocks without the laser or the relative altitude, and warns about the rest', () => {
    expect(planRoof(meta({ lrfAbsAlt: null }), CORNERS, DEFAULTS, DAY).blocks).toContain('no-laser')
    expect(planRoof(meta({ lrfOk: false }), CORNERS, DEFAULTS, DAY).blocks).toContain('no-laser')
    expect(planRoof(meta({ relAlt: null }), CORNERS, DEFAULTS, DAY).blocks).toContain('no-rel-alt')
    expect(planRoof(meta({ rtkFlag: null }), CORNERS, DEFAULTS, DAY).warns).toContain('no-rtk')
    expect(planRoof(meta({ rtkFlag: 16 }), CORNERS, DEFAULTS, DAY).warns).toContain('no-rtk')
    expect(planRoof(meta({ gimbalPitch: -84 }), CORNERS, DEFAULTS, DAY).warns).toContain('tilted')
    expect(planRoof(meta(), CORNERS, DEFAULTS, new Date('2026-11-17T09:00:00+07:00')).warns).toContain('other-day')
    expect(planRoof(meta(), [[0, 3024], [4032, 3024], [4032, 0], [0, 0]], { ...DEFAULTS, distance: 5 }, DAY).warns).not.toContain('many')
    expect(planRoof(meta({ absAlt: 20 }), [[0, 3024], [4032, 3024], [4032, 0], [0, 0]], { ...DEFAULTS, distance: 5 }, DAY).warns).toContain('many')
  })
  it('refuses corners in the wrong order', () => {
    const [a, b, c, d] = CORNERS as [Px, Px, Px, Px]
    expect(planRoof(meta(), [a, b, d, c], DEFAULTS, DAY).blocks).toContain('order')
    expect(planRoof(meta(), [b, a, d, c], DEFAULTS, DAY).blocks).toContain('order')
    expect(planRoof(meta(), [a, b, c], DEFAULTS, DAY).blocks).toContain('corners')
  })
})

describe('a pitched roof', () => {
  // a rectangular face 6 m along the eave, 4 m up the slope on the plan, pitched 30°, with the laser spot (the photo
  // centre) half-way up: its corners as the overview camera really sees them
  const PITCH = 30, K = Math.tan((PITCH * Math.PI) / 180)
  const m = meta({ gimbalRoll: 0, gimbalYaw: 0, flightYaw: 0 })             // the top of the photo faces north
  const cam = cameraOf(m)!
  const seen = (e: number, n: number): Px => toPhoto(cam, [e, n, n * K])     // the roof rises to the north
  const FACE: Px[] = [seen(-3, -2), seen(3, -2), seen(3, 2), seen(-3, 2)]
  const on = { ...DEFAULTS, pitch: PITCH, tilt: PITCH }

  it('finds the face where it really is, not stretched towards the ridge', () => {
    const p = planRoof(m, FACE, on, DAY)
    expect(p.blocks).toEqual([])
    const want = [[-3, -2], [3, -2], [3, 2], [-3, 2]]
    p.face.forEach((c, i) => { expect(c[0]).toBeCloseTo(want[i]![0]!, 3); expect(c[1]).toBeCloseTo(want[i]![1]!, 3); expect(c[2]).toBeCloseTo(want[i]![1]! * K, 3) })
    // a flat plan of the same photo puts the ridge too wide and too far, the eave too narrow
    const flat = planRoof(m, FACE, DEFAULTS, DAY)
    expect(Math.abs(flat.face[2]![0])).toBeGreaterThan(3.5)
    expect(Math.abs(flat.face[0]![0])).toBeLessThan(2.7)
    expect(p.heading).toBeCloseTo(0, 3)
  })
  it('keeps the same distance to the roof on every row', () => {
    const p = planRoof(m, FACE, on, DAY)
    expect(p.rows).toBeGreaterThan(1)
    for (const s of p.shots) {
      // camera position relative to the laser level
      const cz = s.height - p.roofLevel, c = [s.at[0], s.at[1], cz]
      expect(Math.hypot(c[0]! - s.target[0], c[1]! - s.target[1], c[2]! - s.target[2])).toBeCloseTo(15, 6)
      // square to the roof: the nearest roof point is the target itself
      const perp = (cz - s.at[1] * K) * Math.cos((PITCH * Math.PI) / 180)
      expect(perp).toBeCloseTo(15, 6)
    }
    expect(p.clearance).toBeCloseTo(15, 6)
    // rows climb with the roof
    expect(p.height - p.heightMin).toBeGreaterThan(1.5)
    const first = p.shots[0]!, last = p.shots[p.shots.length - 1]!
    expect(last.height - first.height).toBeCloseTo((last.target[1] - first.target[1]) * K, 6)
    expect(p.eave.height).toBeCloseTo(p.roofLevel - 2 * K, 3)
    expect(p.ridge.height).toBeCloseTo(p.roofLevel + 2 * K, 3)
    expect(p.travel).toBe(Math.ceil(p.height + 5))
  })
  it('measures the frame on the roof surface, so rows overlap by 20 % along the slope', () => {
    const p = planRoof(m, FACE, on, DAY)
    expect(p.frame[1]).toBeCloseTo(2.32, 2)
    const rows = [...new Set(p.shots.map((s) => s.v))]
    for (let i = 1; i < rows.length; i++) expect((rows[i]! - rows[i - 1]!) / Math.cos((PITCH * Math.PI) / 180)).toBeLessThanOrEqual(p.frame[1] * 0.8 + 1e-6)
    // straight down on the same roof the frame is longer along the slope
    expect(planRoof(m, FACE, { ...on, tilt: 0 }, DAY).frame[1]).toBeCloseTo(2.32 / Math.cos((PITCH * Math.PI) / 180), 2)
  })
  it('draws every frame back on the photo inside the picture of the roof', () => {
    const p = planRoof(m, FACE, on, DAY)
    for (const s of p.shots) { const [x, y] = toPhoto(cam, s.target); expect(x).toBeGreaterThan(0); expect(x).toBeLessThan(4032); expect(y).toBeGreaterThan(0); expect(y).toBeLessThan(3024) }
  })
  it('reads the pitch off the photo of a rectangular face, and doubts a pitch far from it', () => {
    expect(planRoof(m, FACE, on, DAY).pitchSeen).toBe(30)
    expect(planRoof(m, FACE, on, DAY).warns).not.toContain('pitch-doubt')
    expect(planRoof(m, FACE, { ...on, pitch: 10, tilt: 10 }, DAY).warns).toContain('pitch-doubt')
    expect(planRoof(m, FACE, DEFAULTS, DAY).warns).not.toContain('pitch-doubt')       // switched off: nothing to doubt
    expect(planRoof(meta(), CORNERS, DEFAULTS, DAY).pitchSeen).toBeNull()                // a face drawn as a rectangle on a flat photo
  })
  it('still keeps 5 m from the roof surface', () => {
    expect(planRoof(m, FACE, { ...on, distance: 5 }, DAY).blocks).toEqual([])
    expect(planRoof(m, FACE, { ...on, distance: 5, tilt: 0 }, DAY).blocks).toContain('clearance')   // 5 m straight down is 4.3 m from a 30° roof
    expect(planRoof(m, FACE, { ...on, distance: 4.5 }, DAY).blocks).toContain('clearance')
  })
  it('writes each point with its own height', () => {
    const p = planRoof(m, FACE, on, DAY), files = unzipSync(roofKmz(p, on, m))
    const way = strFromU8(files['wpmz/waylines.wpml']!), tpl = strFromU8(files['wpmz/template.kml']!)
    const hs = [...way.matchAll(/<wpml:executeHeight>([^<]+)</g)].map((r) => Number(r[1]))
    expect(hs.length).toBe(p.shots.length)
    hs.forEach((h, i) => expect(h).toBeCloseTo(p.shots[i]!.height, 2))
    expect(new Set(hs).size).toBe(p.rows)
    expect(tpl).toContain('<wpml:useGlobalHeight>0</wpml:useGlobalHeight>')
    expect(way).toContain('<wpml:gimbalPitchRotateAngle>-60</wpml:gimbalPitchRotateAngle>')
    expect(way).toContain(`<wpml:takeOffSecurityHeight>${p.travel}</wpml:takeOffSecurityHeight>`)
  })
})

describe('heading trim and tile courses', () => {
  const PITCH = 25, K = Math.tan((PITCH * Math.PI) / 180)
  const m = meta({ gimbalRoll: 0, gimbalYaw: 0, flightYaw: 0 })
  const cam = cameraOf(m)!
  const seen = (e: number, n: number): Px => toPhoto(cam, [e, n, n * K])
  // a face 7 m along the eave, 2.72 m along the slope: 8 courses of 0.42 m tiles on 0.33 m battens
  const L = 2.72 * Math.cos((PITCH * Math.PI) / 180)
  const FACE: Px[] = [seen(-3.5, -L / 2), seen(3.5, -L / 2), seen(3.5, L / 2), seen(-3.5, L / 2)]
  const on = { ...DEFAULTS, pitch: PITCH, tilt: PITCH }

  it('turns the heading and the grid by the trim', () => {
    const a = planRoof(m, FACE, on, DAY), b = planRoof(m, FACE, { ...on, trim: 1.5 }, DAY)
    expect(norm180(b.heading - a.heading)).toBeCloseTo(1.5, 6)
    // the frame's side along the eave turns with it
    const side = (p: typeof a) => { const f = p.shots[0]!.frame; return Math.atan2(f[1][0] - f[0][0], f[1][1] - f[0][1]) * 180 / Math.PI }
    expect(norm180(side(b) - side(a))).toBeCloseTo(1.5, 6)
    expect(planRoof(m, FACE, { ...on, trim: -2 }, DAY).blocks).toEqual([])
  })
  it('steps the rows by whole courses and keeps every course whole in a photo', () => {
    const tiles = { length: 0.42, spacing: 0.33 }
    for (const d of [10, 12, 15, 20]) {
      const p = planRoof(m, FACE, { ...on, distance: d, tiles }, DAY)
      expect(p.blocks).toEqual([])
      expect(p.tiles!.step / 0.33).toBeCloseTo(Math.round(p.tiles!.step / 0.33), 6)
      expect(p.tiles!.overlap).toBeGreaterThanOrEqual(0.33 + 2 * 0.15 - 1e-9)
      expect(p.tiles!.courses).toBe(8)
      expect(p.tiles!.whole).toBe(8)
      expect(p.courses.length).toBe(8)
      const rows = [...new Set(p.shots.map((x) => x.v))].sort((x, y) => x - y)
      for (let i = 1; i < rows.length; i++) expect((rows[i]! - rows[i - 1]!) / Math.cos((PITCH * Math.PI) / 180)).toBeCloseTo(p.tiles!.step, 6)
    }
    // 10 m: 1.55 m along the roof, less one course and the error twice (0.63 m) leaves room for 2 courses a row
    expect(planRoof(m, FACE, { ...on, distance: 10, tiles }, DAY).tiles!.step).toBeCloseTo(0.66, 6)
    // 15 m: 2.32 m → 5 courses a row
    expect(planRoof(m, FACE, { ...on, distance: 15, tiles }, DAY).tiles!.step).toBeCloseTo(1.65, 6)
  })
  it('refuses a frame too small to hold a course with the placing error', () => {
    expect(planRoof(m, FACE, { ...on, distance: 5, tiles: { length: 0.42, spacing: 0.33 } }, DAY).blocks).toContain('tile-close')
  })
})

describe('faces that are not rectangles', () => {
  const m = meta({ gimbalRoll: 0, gimbalYaw: 0, flightYaw: 0 })
  const cam = cameraOf(m)!
  const px = (g: [number, number][]) => g.map((p) => toPhoto(cam, p)) as Px[]
  const RECT = px([[-5, -2], [5, -2], [5, 2], [-5, 2]])
  const TRAP = px([[-5, -2], [5, -2], [2, 2], [-2, 2]])          // a hip roof's long face
  const TRI = px([[-5, -2], [5, -2], [0.1, 2], [-0.1, 2]])       // a hip end: both ridge corners at the apex
  const s = { ...DEFAULTS, distance: 8 }
  it('a trapezoid and a triangle are flown without the frames that miss the face', () => {
    const r = planRoof(m, RECT, s, DAY), t = planRoof(m, TRAP, s, DAY), a = planRoof(m, TRI, s, DAY)
    for (const p of [r, t, a]) expect(p.blocks).toEqual([])
    expect(t.shots.length).toBeLessThan(r.shots.length)
    expect(a.shots.length).toBeLessThan(t.shots.length)
    expect(a.heading).toBeCloseTo(r.heading, 3)
    const count = (p: typeof r, row: number) => p.shots.filter((x) => x.row === row).length
    expect(count(t, t.rows - 1)).toBeLessThan(count(t, 0))
    // every spot of the trapezoid is in some frame
    const [fw, fh] = t.frame
    for (let v = -1.95; v < 2; v += 0.3) { const half = 5 - (3 * (v + 2)) / 4; for (let u = -half + 0.05; u < half; u += 0.4) {
      expect(t.shots.some((x) => Math.abs(x.target[0] - u) <= fw / 2 + 1e-6 && Math.abs(x.target[1] - v) <= fh / 2 + 1e-6), `u ${u.toFixed(2)} v ${v.toFixed(2)}`).toBe(true)
    } }
  })
})

describe('heading from a reference photo, or by hand', () => {
  const m = meta({ gimbalRoll: 0, gimbalYaw: 0, flightYaw: 0 })
  const cam = cameraOf(m)!
  const FACE: Px[] = ([[-3, -1.5], [3, -1.5], [3, 1.5], [-3, 1.5]] as [number, number][]).map((g) => toPhoto(cam, g))
  it('turns the heading to the tile lines the photo shows, whichever of the four directions it gives', () => {
    const base = planRoof(m, FACE, DEFAULTS, DAY).heading
    for (const lock of [base + 1.3, base + 1.3 + 90, base + 1.3 - 180, base + 1.3 + 270]) {
      const p = planRoof(m, FACE, { ...DEFAULTS, lock }, DAY)
      expect(p.lockTurn).toBeCloseTo(1.3, 6)
      expect(norm180(p.heading - base)).toBeCloseTo(1.3, 6)
      expect(p.warns).not.toContain('lock-far')
    }
    // the trim still adds to it
    expect(norm180(planRoof(m, FACE, { ...DEFAULTS, lock: base - 2, trim: 0.5 }, DAY).heading - base)).toBeCloseTo(-1.5, 6)
  })
  it('does not follow a photo that disagrees with the corners by more than 10°', () => {
    const base = planRoof(m, FACE, DEFAULTS, DAY).heading
    const p = planRoof(m, FACE, { ...DEFAULTS, lock: base + 25 }, DAY)
    expect(p.warns).toContain('lock-far')
    expect(p.lockTurn).toBeNull()
    expect(norm180(p.heading - base)).toBeCloseTo(0, 6)
  })
  it('by hand: turns once and waits at the first point, then leaves the heading alone', () => {
    const s = { ...DEFAULTS, manualYaw: true }, p = planRoof(m, FACE, s, DAY)
    const way = strFromU8(unzipSync(roofKmz(p, s, m))['wpmz/waylines.wpml']!)
    expect((way.match(/<wpml:waypointHeadingMode>manually</g) ?? []).length).toBe(p.shots.length)
    expect(way).not.toContain('smoothTransition')
    expect((way.match(/<wpml:waypointHeadingAngleEnable>0</g) ?? []).length).toBe(p.shots.length)
    expect((way.match(/>rotateYaw</g) ?? []).length).toBe(1)
    expect(way.indexOf('rotateYaw')).toBeLessThan(way.indexOf('gimbalRotate'))
    expect((way.match(/<wpml:hoverTime>25</g) ?? []).length).toBe(1)
    expect((way.match(/<wpml:hoverTime>1.5</g) ?? []).length).toBe(p.shots.length - 1)
    expect(p.seconds - planRoof(m, FACE, DEFAULTS, DAY).seconds).toBe(25)
    const ids = [...way.slice(0, way.indexOf('</Placemark>')).matchAll(/<wpml:actionId>(\d+)</g)].map((r) => Number(r[1]))
    expect(ids).toEqual([0, 1, 2, 3, 4, 5])
  })
})

describe('the route file', () => {
  it('is a zip with the two WPML files, heights relative to take-off, the M4T and its zoom lens', () => {
    const m = meta(), p = planRoof(m, CORNERS, DEFAULTS, DAY)
    const files = unzipSync(roofKmz(p, DEFAULTS, m, 1794800000000))
    expect(Object.keys(files).sort()).toEqual(['wpmz/template.kml', 'wpmz/waylines.wpml'])
    const way = strFromU8(files['wpmz/waylines.wpml']!), tpl = strFromU8(files['wpmz/template.kml']!)
    for (const x of [way, tpl]) {
      expect(x).toContain('<wpml:flyToWaylineMode>safely</wpml:flyToWaylineMode>')
      expect(x).toContain('<wpml:finishAction>goHome</wpml:finishAction>')
      expect(x).toContain('<wpml:droneEnumValue>99</wpml:droneEnumValue>')
      expect(x).toContain('<wpml:droneSubEnumValue>1</wpml:droneSubEnumValue>')
      expect(x).toContain('<wpml:payloadEnumValue>89</wpml:payloadEnumValue>')
      expect(x).toContain('<wpml:takeOffSecurityHeight>21</wpml:takeOffSecurityHeight>')
      expect(x).not.toContain('globalRTHHeight')
      expect(x).toContain('<wpml:isUseFocalFactor>0</wpml:isUseFocalFactor>')
      expect(x).toContain('xmlns:wpml="http://www.dji.com/wpmz/1.0.6"')
      expect((x.match(/<Placemark>/g) ?? []).length).toBe(p.shots.length)
      // every point: gimbal, zoom 168, hold still, photo with the zoom lens — in that order
      const order = [...x.matchAll(/<wpml:actionActuatorFunc>(\w+)</g)].map((r) => r[1])
      const want = x === way ? ['gimbalRotate', 'zoom', 'hover', 'focus', 'takePhoto'] : ['gimbalRotate', 'zoom', 'hover', 'takePhoto']
      expect(order.slice(0, want.length)).toEqual(want)
      expect(order.length).toBe(p.shots.length * want.length)
      expect((x.match(/<wpml:focalLength>168</g) ?? []).length).toBe(p.shots.length)
      expect((x.match(/<wpml:useGlobalPayloadLensIndex>1</g) ?? []).length).toBe(p.shots.length)
      expect(x).toContain('<wpml:hoverTime>1.5</wpml:hoverTime>')
      expect(x).toContain('<wpml:gimbalPitchRotateAngle>-90</wpml:gimbalPitchRotateAngle>')
      // tags balance
      const open = [...x.matchAll(/<([A-Za-z:]+)[ >]/g)].length, close = [...x.matchAll(/<\/([A-Za-z:]+)>/g)].length
      expect(open).toBe(close)
    }
    expect((way.match(/<wpml:payloadLensIndex>visable</g) ?? []).length).toBe(p.shots.length)
    expect(tpl).toContain('<wpml:imageFormat>visable</wpml:imageFormat>')
    expect(way).toContain('<wpml:executeHeightMode>relativeToStartPoint</wpml:executeHeightMode>')
    expect(tpl).toContain('<wpml:heightMode>relativeToStartPoint</wpml:heightMode>')
    expect((way.match(/<wpml:executeHeight>15.84</g) ?? []).length).toBe(p.shots.length)
    // the first point is where the plan says, within a centimetre
    const [lon, lat] = way.match(/<coordinates>([^<]+)</)![1]!.trim().split(',').map(Number) as [number, number]
    const want = toLonLat(m.lat!, m.lon!, p.shots[0]!.at)
    expect((lon - want[0]) * 108000).toBeLessThan(0.01)
    expect((lat - want[1]) * 110600).toBeLessThan(0.01)
    // and within the face's reach of the camera (a few metres), not somewhere else on earth
    expect(Math.abs(lat - m.lat!) * 110600).toBeLessThan(6)
    expect(Math.abs(lon - m.lon!) * 108000).toBeLessThan(6)
  })
  it('is refused for a blocked plan', () => {
    const m = meta({ lrfAbsAlt: null })
    expect(() => roofKmz(planRoof(m, CORNERS, DEFAULTS, DAY), DEFAULTS, m)).toThrow(/blocked/)
    const ok = meta()
    expect(() => roofKmz(planRoof(ok, CORNERS, { ...DEFAULTS, distance: 4 }, DAY), { ...DEFAULTS, distance: 4 }, ok)).toThrow(/clearance/)
  })
  it('moves a metre north by a metre', () => {
    const [lon, lat] = toLonLat(14.0793, 100.5988, [1, 1])
    expect((lat - 14.0793) * 110623).toBeCloseTo(1, 2)
    expect((lon - 100.5988) * 107990).toBeCloseTo(1, 2)
  })
})

// The route DJI Pilot 2 itself wrote for the Matrice 4T (Waypoint1.kmz, exported on the remote on 11 Dec 2026):
// every element we write must be one Pilot 2 writes in the same file, under the same parent.
describe('against a route exported from DJI Pilot 2', () => {
  const PILOT = {
    'wpmz/template.kml': 'Document>createTime Document>updateTime Document>missionConfig missionConfig>flyToWaylineMode missionConfig>finishAction missionConfig>exitOnRCLost missionConfig>executeRCLostAction missionConfig>takeOffSecurityHeight missionConfig>globalTransitionalSpeed missionConfig>droneInfo droneInfo>droneEnumValue droneInfo>droneSubEnumValue missionConfig>waylineAvoidLimitAreaMode missionConfig>payloadInfo payloadInfo>payloadEnumValue payloadInfo>payloadSubEnumValue payloadInfo>payloadPositionIndex Document>Folder Folder>templateType Folder>templateId Folder>waylineCoordinateSysParam waylineCoordinateSysParam>coordinateMode waylineCoordinateSysParam>heightMode waylineCoordinateSysParam>positioningType Folder>autoFlightSpeed Folder>globalHeight Folder>caliFlightEnable Folder>gimbalPitchMode Folder>globalWaypointHeadingParam globalWaypointHeadingParam>waypointHeadingMode globalWaypointHeadingParam>waypointHeadingAngle globalWaypointHeadingParam>waypointPoiPoint globalWaypointHeadingParam>waypointHeadingPoiIndex Folder>globalWaypointTurnMode Folder>globalUseStraightLine Folder>Placemark Placemark>Point Point>coordinates Placemark>index Placemark>ellipsoidHeight Placemark>height Placemark>waypointHeadingParam waypointHeadingParam>waypointHeadingMode waypointHeadingParam>waypointHeadingAngle waypointHeadingParam>waypointPoiPoint waypointHeadingParam>waypointHeadingPathMode waypointHeadingParam>waypointHeadingPoiIndex Placemark>useGlobalHeight Placemark>useGlobalSpeed Placemark>useGlobalTurnParam Placemark>useStraightLine Placemark>actionGroup actionGroup>actionGroupId actionGroup>actionGroupStartIndex actionGroup>actionGroupEndIndex actionGroup>actionGroupMode actionGroup>actionTrigger actionTrigger>actionTriggerType actionGroup>action action>actionId action>actionActuatorFunc action>actionActuatorFuncParam actionActuatorFuncParam>gimbalRotateMode actionActuatorFuncParam>gimbalPitchRotateEnable actionActuatorFuncParam>gimbalPitchRotateAngle actionActuatorFuncParam>gimbalRollRotateEnable actionActuatorFuncParam>gimbalRollRotateAngle actionActuatorFuncParam>gimbalYawRotateEnable actionActuatorFuncParam>gimbalYawRotateAngle actionActuatorFuncParam>gimbalRotateTimeEnable actionActuatorFuncParam>gimbalRotateTime actionActuatorFuncParam>payloadPositionIndex actionActuatorFuncParam>focalLength actionActuatorFuncParam>isUseFocalFactor actionActuatorFuncParam>hoverTime actionActuatorFuncParam>fileSuffix actionActuatorFuncParam>useGlobalPayloadLensIndex Placemark>isRisky Folder>payloadParam payloadParam>payloadPositionIndex payloadParam>imageFormat',
    'wpmz/waylines.wpml': 'Document>missionConfig missionConfig>flyToWaylineMode missionConfig>finishAction missionConfig>exitOnRCLost missionConfig>executeRCLostAction missionConfig>takeOffSecurityHeight missionConfig>globalTransitionalSpeed missionConfig>droneInfo droneInfo>droneEnumValue droneInfo>droneSubEnumValue missionConfig>waylineAvoidLimitAreaMode missionConfig>payloadInfo payloadInfo>payloadEnumValue payloadInfo>payloadSubEnumValue payloadInfo>payloadPositionIndex Document>Folder Folder>templateId Folder>executeHeightMode Folder>waylineId Folder>distance Folder>duration Folder>autoFlightSpeed Folder>realTimeFollowSurfaceByFov Folder>Placemark Placemark>Point Point>coordinates Placemark>index Placemark>executeHeight Placemark>waypointSpeed Placemark>waypointHeadingParam waypointHeadingParam>waypointHeadingMode waypointHeadingParam>waypointHeadingAngle waypointHeadingParam>waypointPoiPoint waypointHeadingParam>waypointHeadingAngleEnable waypointHeadingParam>waypointHeadingPathMode waypointHeadingParam>waypointHeadingPoiIndex Placemark>waypointTurnParam waypointTurnParam>waypointTurnMode waypointTurnParam>waypointTurnDampingDist Placemark>useStraightLine Placemark>actionGroup actionGroup>actionGroupId actionGroup>actionGroupStartIndex actionGroup>actionGroupEndIndex actionGroup>actionGroupMode actionGroup>actionTrigger actionTrigger>actionTriggerType actionGroup>action action>actionId action>actionActuatorFunc action>actionActuatorFuncParam actionActuatorFuncParam>gimbalRotateMode actionActuatorFuncParam>gimbalPitchRotateEnable actionActuatorFuncParam>gimbalPitchRotateAngle actionActuatorFuncParam>gimbalRollRotateEnable actionActuatorFuncParam>gimbalRollRotateAngle actionActuatorFuncParam>gimbalYawRotateEnable actionActuatorFuncParam>gimbalYawRotateAngle actionActuatorFuncParam>gimbalRotateTimeEnable actionActuatorFuncParam>gimbalRotateTime actionActuatorFuncParam>payloadPositionIndex actionActuatorFuncParam>focalLength actionActuatorFuncParam>isUseFocalFactor actionActuatorFuncParam>hoverTime actionActuatorFuncParam>focusX actionActuatorFuncParam>focusY actionActuatorFuncParam>focusRegionWidth actionActuatorFuncParam>focusRegionHeight actionActuatorFuncParam>isPointFocus actionActuatorFuncParam>isInfiniteFocus actionActuatorFuncParam>isCalibrationFocus actionActuatorFuncParam>fileSuffix actionActuatorFuncParam>useGlobalPayloadLensIndex actionActuatorFuncParam>payloadLensIndex Placemark>waypointGimbalHeadingParam waypointGimbalHeadingParam>waypointGimbalPitchAngle waypointGimbalHeadingParam>waypointGimbalYawAngle Placemark>isRisky Placemark>waypointWorkType',
  }
  const pairs = (xml: string) => {
    const out = new Set<string>(), stack: string[] = []
    for (const m of xml.matchAll(/<(\/)?(?:wpml:)?([A-Za-z]+)[^>]*>/g)) {
      if (m[2] === 'xml' || m[2] === 'kml') continue
      if (m[1]) stack.pop(); else { if (stack.length) out.add(`${stack[stack.length - 1]}>${m[2]}`); stack.push(m[2]!) }
    }
    return out
  }
  it('writes only elements Pilot 2 writes, in the same places, and all of them', () => {
    const m = meta(), files = unzipSync(roofKmz(planRoof(m, CORNERS, DEFAULTS, DAY), DEFAULTS, m))
    for (const name of ['wpmz/template.kml', 'wpmz/waylines.wpml'] as const) {
      const ours = pairs(strFromU8(files[name]!)), theirs = new Set(PILOT[name].split(' '))
      expect([...ours].filter((x) => !theirs.has(x))).toEqual([])
      expect([...theirs].filter((x) => !ours.has(x))).toEqual([])
    }
  })
})

describe('several faces in one route', () => {
  const m = meta({ gimbalRoll: 0, gimbalYaw: 0, flightYaw: 0 })
  const cam = cameraOf(m)!
  const px = (g: [number, number][]) => g.map((p) => toPhoto(cam, p)) as Px[]
  // a gable roof seen from above: the south face rises north to the ridge on y = 0, the north face rises south
  const SOUTH = px([[-3, -2.5], [3, -2.5], [3, 0], [-3, 0]])
  const NORTH = px([[3, 2.5], [-3, 2.5], [-3, 0], [3, 0]])
  const s = { ...DEFAULTS, distance: 8, pitch: 25, tilt: 25 }
  const r = planRoofs(m, [SOUTH, NORTH], s, DAY)
  it('flies each face with its own heading and climbs to the travel height between them', () => {
    expect(r.blocks).toEqual([])
    const a = planRoof(m, SOUTH, { ...s, travel: r.travel }, DAY), b = planRoof(m, NORTH, { ...s, travel: r.travel }, DAY)
    expect(r.photos).toBe(a.shots.length + b.shots.length)
    expect(r.shots.length).toBe(r.photos + 2)
    expect(Math.abs(norm180(a.heading - 0))).toBeLessThan(1)
    expect(Math.abs(norm180(b.heading - 180))).toBeLessThan(1)
    const t = r.shots.findIndex((x) => x.transit)
    expect(t).toBe(a.shots.length)
    const [up, down] = [r.shots[t]!, r.shots[t + 1]!]
    expect(up.at).toEqual(r.shots[t - 1]!.at); expect(down.at).toEqual(r.shots[t + 2]!.at)
    expect(up.height).toBe(r.travel); expect(down.height).toBe(r.travel)
    expect(r.travel).toBeGreaterThanOrEqual(r.height + 2)
    expect(r.shots.filter((x) => !x.transit && x.face === 0).every((x) => Math.abs(norm180(x.heading! - a.heading)) < 1e-9)).toBe(true)
    expect(r.shots.filter((x) => !x.transit && x.face === 1).every((x) => Math.abs(norm180(x.heading! - b.heading)) < 1e-9)).toBe(true)
  })
  it('writes one file with a heading per point, no photo where it only passes through, names by face', () => {
    const [kmz] = roofRouteKmz(r, s, m)
    const back = readRouteKmz(kmz!)
    expect(back.points.length).toBe(r.shots.length)
    expect(back.points.filter((p) => !p.pitches.length).length).toBe(2)
    expect(back.photos).toBe(r.photos)
    expect(back.points[0]!.tags[0]).toBe('F1R01P001')
    expect(back.points.at(-1)!.tags[0]).toMatch(/^F2R\d\dP\d{3}$/)
    expect(Math.abs(norm180(back.points.at(-1)!.heading - 180))).toBeLessThan(1)
    expect(back.travel).toBe(r.travel)
  })
  it('flying by hand is one face only', () => {
    expect(planRoofs(m, [SOUTH, NORTH], { ...s, manualYaw: true }, DAY).manualYaw).toBe(false)
    expect(planRoofs(m, [SOUTH], { ...s, manualYaw: true }, DAY).manualYaw).toBe(true)
  })
  it('one face writes exactly what the one-face route wrote before', () => {
    const one = planRoofs(m, [SOUTH], s, DAY), p = planRoof(m, SOUTH, s, DAY)
    const a = unzipSync(roofRouteKmz(one, s, m, 1)[0]!), b = unzipSync(roofKmz(p, s, m, 1))
    for (const f of ['wpmz/template.kml', 'wpmz/waylines.wpml']) expect(strFromU8(a[f]!)).toBe(strFromU8(b[f]!))
  })
  it('an incomplete face blocks the route', () => {
    expect(planRoofs(m, [SOUTH, NORTH.slice(0, 3)], s, DAY).blocks).toContain('corners')
  })
})

describe('a battery per file', () => {
  const m = meta({ gimbalRoll: 0, gimbalYaw: 0, flightYaw: 0 })
  const cam = cameraOf(m)!
  const px = (g: [number, number][]) => g.map((p) => toPhoto(cam, p)) as Px[]
  const SOUTH = px([[-3, -2.5], [3, -2.5], [3, 0], [-3, 0]]), NORTH = px([[3, 2.5], [-3, 2.5], [-3, 0], [3, 0]])
  const s = { ...DEFAULTS, distance: 5, pitch: 25, tilt: 25 }
  it('cuts the route so each file fits one battery, and never ends a file on the climb out of a face', () => {
    const whole = planRoofs(m, [SOUTH, NORTH], s, DAY)
    const minutes = Math.ceil((whole.seconds / 2.5 + BATTERY_ALLOW) / 60)
    const r = planRoofs(m, [SOUTH, NORTH], { ...s, battery: minutes }, DAY)
    expect(r.parts.length).toBeGreaterThanOrEqual(3)
    expect(r.parts[0]![0]).toBe(0); expect(r.parts.at(-1)![1]).toBe(r.shots.length)
    r.parts.forEach(([a, b], i) => {
      if (i) expect(a).toBe(r.parts[i - 1]![1])
      expect(r.partSeconds[i]).toBeLessThanOrEqual(minutes * 60 - BATTERY_ALLOW)
      if (b < r.shots.length) expect(r.shots[b - 1]!.transit).toBeFalsy()
    })
    // even files: none much shorter than the others
    expect(Math.min(...r.partSeconds)).toBeGreaterThan(0.6 * Math.max(...r.partSeconds))
    expect(roofRouteKmz(r, { ...s, battery: minutes }, m).length).toBe(r.parts.length)
    const n = roofRouteKmz(r, { ...s, battery: minutes }, m).reduce((sum, f) => sum + readRouteKmz(f).photos, 0)
    expect(n).toBe(r.photos)
  })
  it('without a battery time only 150 points cut it', () => {
    const shots = Array.from({ length: 320 }, (_, i) => ({ at: [i * 0.5, 0] as [number, number], height: 10, row: 0 }))
    expect(splitRoute(shots, null).map(([a, b]) => b - a)).toEqual([150, 150, 20])
    expect(routeTime(shots).lengthM).toBeCloseTo(159.5, 6)
  })
})

describe('the wide camera', () => {
  it('plans with the 24 mm frame and writes its zoom, read back as the wide lens', () => {
    const m = meta({ gimbalRoll: 0, gimbalYaw: 0, flightYaw: 0 })
    const cam = cameraOf(m)!
    const face = ([[-6, -4], [6, -4], [6, 4], [-6, 4]] as [number, number][]).map((p) => toPhoto(cam, p)) as Px[]
    const s = { ...DEFAULTS, lens: 'wide' as const, distance: 10 }
    const w = planRoofs(m, [face], s, DAY), z = planRoofs(m, [face], { ...s, lens: 'tele' }, DAY)
    expect(w.blocks).toEqual([])
    expect(w.faces[0]!.frame[0]).toBeCloseTo(14.4, 1)        // a 4:3 frame with the 24 mm lens's diagonal, at 10 m
    expect(w.photos).toBeLessThan(z.photos)
    const kmz = roofRouteKmz(w, s, m)[0]!
    expect(strFromU8(unzipSync(kmz)['wpmz/waylines.wpml']!)).toContain('<wpml:focalLength>24</wpml:focalLength>')
    expect(readRouteKmz(kmz).lens.key).toBe('wide')
  })
})
