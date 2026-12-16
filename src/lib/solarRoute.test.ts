import { describe, expect, it } from 'vitest'
import { strFromU8, unzipSync } from 'fflate'
import type { PhotoMeta } from './photoMeta'
import { DEFAULTS, IR_GSD_MAX_CM, cameraOf, norm180, planRoofs, roofRouteKmz, toLonLat, toPhoto, type Px, type Settings } from './roofRoute'
import { readRouteKmz } from './flightCheck'
import { SOLAR_DEFAULTS, glareAngle, irGsdCm, irMaxDistance, laserSpots, slopeFrom } from './solarRoute'

const photo = (o: Partial<PhotoMeta>): PhotoMeta => ({
  lat: 14.0184, lon: 100.766, absAlt: 20, relAlt: 30, gimbalYaw: 0, gimbalPitch: -90, gimbalRoll: 0, flightYaw: 0,
  lrfDistance: 24, lrfAbsAlt: -4, lrfOk: true, lrfLat: 14.0184, lrfLon: 100.766, rtkFlag: 50, imageSource: 'WideCamera', model: 'M4T',
  takenAt: new Date().toISOString(), focal35: 24, width: 4032, height: 3024, ...o,
})

describe('pitch from laser spots', () => {
  // a surface rising 15° towards bearing 30°
  const g = Math.tan((15 * Math.PI) / 180), ux = Math.sin(Math.PI / 6), uy = Math.cos(Math.PI / 6)
  const on = (x: number, y: number) => ({ x, y, z: 6 + g * (x * ux + y * uy) })
  it('two spots straight up the slope', () => {
    const s = slopeFrom([on(0, 0), on(4 * ux, 4 * uy)])!
    expect(s.pitch).toBeCloseTo(15, 6); expect(s.up).toBeCloseTo(30, 6); expect(s.run).toBeCloseTo(4, 6); expect(s.plane).toBe(false)
    expect(s.err).toBeGreaterThan(0.9); expect(s.err).toBeLessThan(1.1)
    // whichever is given first
    expect(slopeFrom([on(4 * ux, 4 * uy), on(0, 0)])!.up).toBeCloseTo(30, 6)
  })
  it('three spots give the true pitch even when none is straight above another', () => {
    const s = slopeFrom([on(0, 0), on(5, 0.5), on(1, 4)])!
    expect(s.pitch).toBeCloseTo(15, 6); expect(s.up).toBeCloseTo(30, 6); expect(s.plane).toBe(true)
    // two spots across the slope would read too little: that is what the third is for
    expect(slopeFrom([on(0, 0), on(5, 0.5)])!.pitch).toBeLessThan(10)
  })
  it('spots under a metre apart say nothing', () => {
    expect(slopeFrom([on(0, 0), on(0.3, 0.4)])).toBeNull()
    expect(slopeFrom([on(0, 0)])).toBeNull()
  })
  it('reads the spots from the files: height from range and gimbal angle', () => {
    const lat0 = 14.0184, lon0 = 100.766
    const at = (x: number, y: number, z: number, pitchDeg: number) => {
      const [lon, lat] = toLonLat(lat0, lon0, [x, y]), d = (12 - z) / Math.sin((-pitchDeg * Math.PI) / 180)
      return photo({ relAlt: 12, absAlt: 2, gimbalPitch: pitchDeg, lrfDistance: d, lrfLat: lat, lrfLon: lon, lrfAbsAlt: Math.round((z - 10) * 10) / 10 })
    }
    const lo = on(0, 0), hi = on(4 * ux, 4 * uy)
    const { spots, error, rtk } = laserSpots([at(lo.x, lo.y, lo.z, -50), at(hi.x, hi.y, hi.z, -42)])
    expect(error).toBeNull(); expect(rtk).toBe(true)
    expect(slopeFrom(spots)!.pitch).toBeCloseTo(15, 3)
    expect(laserSpots([photo({ lrfOk: false })]).error).toBe('no-laser')
    expect(laserSpots([photo({}), photo({ relAlt: 12 })]).error).toBe('takeoff')
  })
})

describe('the thermal route', () => {
  const m = photo({})
  const cam = cameraOf(m)!
  const px = (g: [number, number][]) => g.map((p) => toPhoto(cam, p)) as Px[]
  const SOUTH = px([[-8, -5], [8, -5], [8, 0], [-8, 0]]), NORTH = px([[8, 5], [-8, 5], [-8, 0], [8, 0]])
  const s: Settings = { ...DEFAULTS, ...SOLAR_DEFAULTS, fix: null }
  it('3 cm a pixel at about 30 m, and no route beyond it', () => {
    // the real file of 9 Dec 2026 was taken 66.7 m from the modules: 6.8 cm a pixel
    expect(irGsdCm(66.676)).toBeGreaterThan(6.6); expect(irGsdCm(66.676)).toBeLessThan(6.9)
    expect(irGsdCm(20)).toBeGreaterThan(1.9); expect(irGsdCm(20)).toBeLessThan(2.1)
    expect(irGsdCm(irMaxDistance(IR_GSD_MAX_CM))).toBeLessThanOrEqual(3)
    expect(irMaxDistance(IR_GSD_MAX_CM)).toBe(29.5)
    expect(planRoofs(m, [SOUTH], { ...s, distance: 32 }).blocks).toContain('gsd')
    expect(planRoofs(m, [SOUTH], s).blocks).toEqual([])
  })
  it('both faces of a gable: square to the modules, each face its own heading, thermal and visible photo kept', () => {
    const r = planRoofs(m, [SOUTH, NORTH], s)
    expect(r.blocks).toEqual([])
    expect(r.faces[0]!.gimbalPitch).toBe(-75); expect(r.faces[1]!.gimbalPitch).toBe(-75)
    expect(Math.abs(Math.abs(r.faces[0]!.heading - r.faces[1]!.heading) - 180)).toBeLessThan(1)
    expect(r.faces[0]!.clearance).toBeCloseTo(20, 6)
    const kmz = roofRouteKmz(r, s, m)[0]!, way = strFromU8(unzipSync(kmz)['wpmz/waylines.wpml']!), tpl = strFromU8(unzipSync(kmz)['wpmz/template.kml']!)
    expect(tpl).toContain('<wpml:imageFormat>visable,ir</wpml:imageFormat>')
    expect(way).toContain('<wpml:payloadLensIndex>visable,ir</wpml:payloadLensIndex>')
    expect(way).toContain('<wpml:focalLength>24</wpml:focalLength>')
    expect(way).toContain('<wpml:gimbalPitchRotateAngle>-75</wpml:gimbalPitchRotateAngle>')
    expect(readRouteKmz(kmz).lens.key).toBe('ir')
  })
  it('the gimbal never looks up past −70°, however steep the modules', () => {
    const r = planRoofs(m, [SOUTH], { ...s, pitch: 30, tilt: 30 })
    expect(r.faces[0]!.gimbalPitch).toBe(-70)
  })
})

describe('one heading for the whole route', () => {
  const m = photo({})
  const cam = cameraOf(m)!
  const px = (g: [number, number][]) => g.map((p) => toPhoto(cam, p)) as Px[]
  const SOUTH = px([[-8, -5], [8, -5], [8, 0], [-8, 0]]), NORTH = px([[8, 5], [-8, 5], [-8, 0], [8, 0]])
  const s: Settings = { ...DEFAULTS, ...SOLAR_DEFAULTS, distance: 12, fix: 0 }
  const covered = (f: (typeof r)['faces'][number], y0: number, y1: number) => {
    for (let x = -7.9; x < 8; x += 0.7) for (let y = y0 + 0.1; y < y1; y += 0.6)
      expect(f.shots.some((sh) => { const xs = sh.frame.map((c) => c[0]), ys = sh.frame.map((c) => c[1]); return x >= Math.min(...xs) - 1e-6 && x <= Math.max(...xs) + 1e-6 && y >= Math.min(...ys) - 1e-6 && y <= Math.max(...ys) + 1e-6 }), `x ${x.toFixed(1)} y ${y.toFixed(1)}`).toBe(true)
  }
  const r = planRoofs(m, [SOUTH, NORTH], s)
  it('both sides of a gable are flown facing the same way, looking straight down', () => {
    expect(r.blocks).toEqual([]); expect(r.warns).not.toContain('skew')
    const hs = r.shots.filter((x) => !x.transit).map((x) => x.heading!)
    expect(Math.max(...hs.map((h) => Math.abs(norm180(h - hs[0]!))))).toBeLessThan(1e-9)
    expect(Math.abs(norm180(hs[0]! - r.faces[0]!.up))).toBeLessThan(1e-9)
    expect(Math.abs(Math.abs(norm180(r.faces[1]!.up - r.faces[0]!.up)) - 180)).toBeLessThan(1)
    expect(r.faces.every((f) => f.gimbalPitch === -90)).toBe(true)
    // straight above each spot, the set distance above it
    for (const f of r.faces) for (const x of f.shots) { expect(x.at[0]).toBeCloseTo(x.target[0], 9); expect(x.at[1]).toBeCloseTo(x.target[1], 9); expect(x.height - f.roofLevel - x.target[2]).toBeCloseTo(12, 9) }
    covered(r.faces[0]!, -5, 0); covered(r.faces[1]!, 0, 5)
    const way = strFromU8(unzipSync(roofRouteKmz(r, s, m)[0]!)['wpmz/waylines.wpml']!)
    expect(new Set([...way.matchAll(/<wpml:waypointHeadingAngle>([^<]*)</g)].map((x) => x[1])).size).toBe(1)
    expect(way).not.toContain('<wpml:gimbalPitchRotateAngle>-75<')
  })
  it('a quarter turn: facing along the ridge, the frame lies the other way and still covers the face', () => {
    const q = planRoofs(m, [SOUTH, NORTH], { ...s, fix: 1 })
    expect(Math.abs(norm180(q.faces[0]!.heading - r.faces[0]!.heading - 90))).toBeLessThan(1e-9)
    expect(q.faces[0]!.frame[0]).toBeCloseTo(r.faces[0]!.frame[1] * Math.cos((15 * Math.PI) / 180), 6)
    expect(q.faces[0]!.frame[0]).toBeLessThan(r.faces[0]!.frame[0])
    covered(q.faces[0]!, -5, 0); covered(q.faces[1]!, 0, 5)
  })
  it('lines up and down the slope: the same photos, flown the other way', () => {
    const e = planRoofs(m, [SOUTH], s), l = planRoofs(m, [SOUTH], { ...s, lines: 'slope' })
    expect(l.photos).toBe(e.photos)
    const key = (x: { target: number[] }) => `${x.target[0]!.toFixed(3)},${x.target[1]!.toFixed(3)}`
    expect(new Set(l.faces[0]!.shots.map(key))).toEqual(new Set(e.faces[0]!.shots.map(key)))
    const a = l.faces[0]!.shots[0]!, b = l.faces[0]!.shots[1]!, c = e.faces[0]!.shots[0]!, d = e.faces[0]!.shots[1]!
    expect(a.target[0]).toBeCloseTo(b.target[0], 6); expect(a.target[1]).not.toBeCloseTo(b.target[1], 1)
    expect(c.target[1]).toBeCloseTo(d.target[1], 6)
    expect(l.faces[0]!.rows).toBe(e.faces[0]!.cols)
  })
  it('a face not square to the heading is flagged', () => {
    const SKEW = px([[-8, -5], [8, -1], [7, 3], [-9, -1]])
    expect(planRoofs(m, [SOUTH, SKEW], s).warns).toContain('skew')
  })
})

describe('as SPECTRA reads them: straight down, one heading, a module whole in some frame', () => {
  const m = photo({})
  const cam = cameraOf(m)!
  const px = (g: [number, number][]) => g.map((p) => toPhoto(cam, p)) as Px[]
  const SOUTH = px([[-12, -8], [12, -8], [12, 0], [-12, 0]]), NORTH = px([[12, 8], [-12, 8], [-12, 0], [12, 0]])
  const s: Settings = { ...DEFAULTS, ...SOLAR_DEFAULTS }
  const r = planRoofs(m, [SOUTH, NORTH], s)
  it('the defaults: nose along the lines, long side of the frame across them', () => {
    expect(r.blocks).toEqual([])
    expect(r.faces.every((f) => f.gimbalPitch === -90)).toBe(true)
    const f = r.faces[0]!
    expect(Math.abs(Math.abs(norm180(f.heading - f.up)) - 90)).toBeLessThan(1e-9)
    expect(f.frame[1]).toBeGreaterThan(f.frame[0])                       // up the slope (across the lines) is the long side
    expect(f.shots[0]!.target[1]).toBeCloseTo(f.shots[1]!.target[1], 6)  // a line runs along the eave
  })
  it('a 2.3 m module anywhere on the face, lying either way, is whole in one frame', () => {
    const L = 2.3
    r.faces.forEach((f, fi) => {
      const y0 = fi === 0 ? -8 : 0
      for (let x = -12 + L / 2; x <= 12 - L / 2; x += 0.9) for (let y = y0 + L / 2; y <= y0 + 8 - L / 2; y += 0.7)
        expect(f.shots.some((sh) => { const xs = sh.frame.map((c) => c[0]), ys = sh.frame.map((c) => c[1]); return x - L / 2 >= Math.min(...xs) - 1e-6 && x + L / 2 <= Math.max(...xs) + 1e-6 && y - L / 2 >= Math.min(...ys) - 1e-6 && y + L / 2 <= Math.max(...ys) + 1e-6 }), `face ${fi} x ${x.toFixed(1)} y ${y.toFixed(1)}`).toBe(true)
    })
  })
  it('more photos than the plain overlap, and none when the frame is too small for a module', () => {
    expect(r.photos).toBeGreaterThan(planRoofs(m, [SOUTH, NORTH], { ...s, module: null }).photos - 1)
    const f = r.faces[0]!, steps = f.shots.filter((x) => x.row === 0).map((x) => x.target[0]).sort((a, b) => a - b)
    expect(f.frame[0] - (steps[1]! - steps[0]!)).toBeGreaterThanOrEqual(2.3 + 1.2 - 1e-6)
    expect(planRoofs(m, [SOUTH], { ...s, distance: 5 }).blocks).toContain('small')
  })
})

describe('sun glare', () => {
  it('the mirrored sun in the lens, and away from it', () => {
    // level modules, camera straight above, sun overhead: straight into the lens
    expect(glareAngle(0, 0, 0, 180, 89.9)!).toBeLessThan(1)
    // modules facing south at 15° (up the slope = north), camera square to them, sun 15° off the zenith to the south
    expect(glareAngle(0, 15, 15, 180, 75)!).toBeLessThan(0.01)
    expect(glareAngle(0, 15, 15, 180, 40)!).toBeCloseTo(35, 4)
    expect(glareAngle(0, 15, 15, 180, -5)).toBeNull()
  })
})
