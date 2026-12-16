import { describe, expect, it } from 'vitest'
import { strFromU8, unzipSync } from 'fflate'
import type { PhotoMeta } from './photoMeta'
import { DEFAULTS, IR_GSD_MAX_CM, cameraOf, planRoofs, roofRouteKmz, toLonLat, toPhoto, type Px, type Settings } from './roofRoute'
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
  const s: Settings = { ...DEFAULTS, ...SOLAR_DEFAULTS }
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
