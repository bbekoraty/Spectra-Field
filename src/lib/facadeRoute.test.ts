import { describe, expect, it } from 'vitest'
import { strFromU8, unzipSync } from 'fflate'
import type { PhotoMeta } from './photoMeta'
import { FACADE_DEFAULTS, MIN_FLOOR, cover, facadeKmz, planFacade, toXY } from './facadeRoute'
import { toLonLat } from './roofRoute'

const DAY = new Date('2026-12-11T18:00:00+07:00')
const photo = (o: Partial<PhotoMeta>): PhotoMeta => ({
  lat: null, lon: null, absAlt: null, relAlt: null, gimbalYaw: null, gimbalPitch: null, gimbalRoll: 0, flightYaw: null,
  lrfDistance: null, lrfAbsAlt: null, lrfOk: true, lrfLat: null, lrfLon: null, rtkFlag: 50, imageSource: 'WideCamera', model: 'M4T',
  takenAt: '2026-12-11T17:39:44+07:00', focal35: 24, width: 4032, height: 3024, ...o,
})
// Matrice 4T files of 11 Dec 2026: one stand point 14–17 m from the wall, aimed at the sign's top-left and top-right
const TL = photo({ lat: 14.018395355, lon: 100.765877939, absAlt: -22.621, relAlt: 4.418, gimbalYaw: 58.6, gimbalPitch: 10.6, lrfDistance: 17.299, lrfLat: 14.0184735, lrfLon: 100.7660105, lrfAbsAlt: -19.4 })
const TR = photo({ lat: 14.01839391, lon: 100.765878213, absAlt: -22.644, relAlt: 4.397, gimbalYaw: 117.3, gimbalPitch: 12, lrfDistance: 15.716, lrfLat: 14.0183315, lrfLon: 100.7660026, lrfAbsAlt: -19.4 })
// the same two corners from a second stand point, 9 m from the wall
const TL2 = photo({ lat: 14.018393747, lon: 100.765928872, absAlt: -22.556, relAlt: 4.476, lrfLat: 14.0184743, lrfLon: 100.7660111, lrfAbsAlt: -19.5 })
const TR2 = photo({ lat: 14.018391835, lon: 100.765929308, absAlt: -22.547, relAlt: 4.491, lrfLat: 14.0183314, lrfLon: 100.7660027, lrfAbsAlt: -19.3 })

describe('a wall from two real photos', () => {
  const p = planFacade(TL, TR, FACADE_DEFAULTS, DAY)
  it('reads the width, the top and the facing direction', () => {
    expect(p.blocks).toEqual([])
    expect(p.width).toBeCloseTo(15.73, 1)
    expect(p.spots[0].z).toBeCloseTo(7.64, 1)
    expect(p.spots[1].z).toBeCloseTo(7.64, 1)
    expect(p.heading).toBeCloseTo(93.1, 0)          // the aircraft stood west of the wall, looking east
  })
  it('gives the same wall from the other stand point, and whichever photo comes first', () => {
    const q = planFacade(TL2, TR2, FACADE_DEFAULTS, DAY)
    expect(Math.abs(q.width - p.width)).toBeLessThan(0.15)
    expect(Math.abs(q.heading - p.heading)).toBeLessThan(0.5)
    const r = planFacade(TR, TL, FACADE_DEFAULTS, DAY)
    expect(r.heading).toBeCloseTo(p.heading, 4)
    expect(r.shots.length).toBe(p.shots.length)
    const where = (x: typeof p, i: number) => toLonLat(x.origin.lat, x.origin.lon, x.shots[i]!.at)
    for (const i of [0, p.shots.length - 1]) { expect(where(r, i)[0]).toBeCloseTo(where(p, i)[0], 7); expect(where(r, i)[1]).toBeCloseTo(where(p, i)[1], 7) }
  })
  it('keeps every point at the set distance, on the side the aircraft stood, facing the wall', () => {
    const a = toXY(p.origin.lat, p.origin.lon, TL.lrfLat!, TL.lrfLon!), b = toXY(p.origin.lat, p.origin.lon, TR.lrfLat!, TR.lrfLon!)
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L]
    const cam = toXY(p.origin.lat, p.origin.lon, TL.lat!, TL.lon!), sideCam = Math.sign((cam[0] - a[0]) * n[0]! + (cam[1] - a[1]) * n[1]!)
    for (const x of p.shots) {
      const d = (x.at[0] - a[0]) * n[0]! + (x.at[1] - a[1]) * n[1]!
      expect(Math.abs(d)).toBeCloseTo(FACADE_DEFAULTS.distance, 6)
      expect(Math.sign(d)).toBe(sideCam)
    }
    // flying along the heading from a point reaches the wall
    const h = (p.heading * Math.PI) / 180, x = p.shots[0]!
    const hit = [x.at[0] + Math.sin(h) * FACADE_DEFAULTS.distance, x.at[1] + Math.cos(h) * FACADE_DEFAULTS.distance]
    expect(Math.abs((hit[0]! - a[0]) * n[0]! + (hit[1]! - a[1]) * n[1]!)).toBeLessThan(1e-6)
  })
  it('starts at the top left, covers the margin, and never flies under the lowest height', () => {
    expect(p.shots[0]!.height).toBe(p.height)
    expect(p.shots[0]!.u).toBeLessThan(p.shots[1]!.u)
    const [fw, fh] = p.frame
    expect(Math.min(...p.photos.map((x) => x.u)) - fw / 2).toBeCloseTo(-0.5, 6)
    expect(Math.max(...p.photos.map((x) => x.u)) + fw / 2).toBeCloseTo(p.width + 0.5, 6)
    expect(Math.max(...p.photos.map((x) => x.z)) + fh / 2).toBeCloseTo(Math.max(p.spots[0].z, p.spots[1].z) + 0.5, 6)
    expect(Math.min(...p.photos.map((x) => x.z)) - fh / 2).toBeCloseTo(0, 6)
    expect(p.heightMin).toBe(FACADE_DEFAULTS.floor)
    for (const x of p.shots) expect(x.height).toBeGreaterThanOrEqual(FACADE_DEFAULTS.floor)
    // what is under the lowest height is photographed from it, looking down
    const low = p.shots.filter((x) => x.height === FACADE_DEFAULTS.floor)
    expect(low.length).toBe(p.cols)
    expect(low[0]!.more!.length).toBeGreaterThan(0)
    expect(Math.min(...p.photos.map((x) => x.pitch))).toBeLessThan(-5)
    expect(p.photos.length).toBe(p.rows * p.cols)
    // no two points nearer than half a metre
    for (let i = 1; i < p.shots.length; i++) expect(Math.hypot(p.shots[i]!.at[0] - p.shots[i - 1]!.at[0], p.shots[i]!.at[1] - p.shots[i - 1]!.at[1], p.shots[i]!.height - p.shots[i - 1]!.height)).toBeGreaterThan(0.5)
  })
  it('writes one photo per frame, the low ones with their own gimbal pitch', () => {
    const files = facadeKmz(p, FACADE_DEFAULTS)
    expect(files.length).toBe(1)
    const way = strFromU8(unzipSync(files[0]!)['wpmz/waylines.wpml']!)
    expect((way.match(/>takePhoto</g) ?? []).length).toBe(p.photos.length)
    expect((way.match(/>gimbalRotate</g) ?? []).length).toBe(p.photos.length)
    expect((way.match(/<Placemark>/g) ?? []).length).toBe(p.shots.length)
    expect(way).toContain(`<wpml:gimbalPitchRotateAngle>${Math.min(...p.photos.map((x) => x.pitch)).toFixed(1).replace(/\.0$/, '')}</wpml:gimbalPitchRotateAngle>`)
    expect(way).toContain('<wpml:gimbalPitchRotateAngle>0</wpml:gimbalPitchRotateAngle>')
    expect(way).toContain('<wpml:executeHeightMode>relativeToStartPoint</wpml:executeHeightMode>')
  })
})

describe('limits', () => {
  it('no route without an RTK fix or the laser', () => {
    expect(planFacade(TL, { ...TR, rtkFlag: 16 }, FACADE_DEFAULTS, DAY).blocks).toContain('no-rtk')
    expect(planFacade({ ...TL, lrfOk: false }, TR, FACADE_DEFAULTS, DAY).blocks).toContain('no-laser')
    expect(() => facadeKmz(planFacade(TL, { ...TR, rtkFlag: 16 }, FACADE_DEFAULTS, DAY), FACADE_DEFAULTS)).toThrow()
  })
  it('5 m from whatever sticks out most', () => {
    expect(planFacade(TL, TR, { ...FACADE_DEFAULTS, distance: 5 }, DAY).blocks).toEqual([])
    expect(planFacade(TL, TR, { ...FACADE_DEFAULTS, distance: 5.5, proud: 1 }, DAY).blocks).toContain('clearance')
    expect(planFacade(TL, TR, { ...FACADE_DEFAULTS, distance: 4 }, DAY).blocks).toContain('clearance')
  })
  it('the lowest flying height cannot go under the fixed minimum', () => {
    const p = planFacade(TL, TR, { ...FACADE_DEFAULTS, floor: 0.5 }, DAY)
    expect(p.heightMin).toBe(MIN_FLOOR)
  })
  it('travel height 2 m above the route', () => {
    const p = planFacade(TL, TR, FACADE_DEFAULTS, DAY)
    expect(p.travel).toBeGreaterThanOrEqual(p.height + 2)
    expect(planFacade(TL, TR, { ...FACADE_DEFAULTS, travel: Math.floor(p.height) }, DAY).blocks).toContain('travel')
  })
  it('photos from the two sides of the wall, or of one spot, are refused', () => {
    expect(planFacade(TL, { ...TR, lon: 100.7661 }, FACADE_DEFAULTS, DAY).blocks).toContain('sides')
    expect(planFacade(TL, { ...TL }, FACADE_DEFAULTS, DAY).blocks).toContain('same-spot')
    expect(planFacade(TL, { ...TR, relAlt: 9 }, FACADE_DEFAULTS, DAY).blocks).toContain('takeoff')
  })
  it('more than 150 points are cut into files', () => {
    const s = { ...FACADE_DEFAULTS, distance: 5 }, p = planFacade(TL, TR, s, DAY)
    expect(p.shots.length).toBeGreaterThan(150)
    expect(p.warns).toContain('parts')
    const files = facadeKmz(p, s)
    expect(files.length).toBe(Math.ceil(p.shots.length / 150))
    const count = files.map((f) => (strFromU8(unzipSync(f)['wpmz/waylines.wpml']!).match(/<Placemark>/g) ?? []).length)
    expect(Math.max(...count)).toBeLessThanOrEqual(150)
    expect(count.reduce((x, y) => x + y, 0)).toBe(p.shots.length)
  })
  it('a wider margin and a higher bottom change what is covered', () => {
    const p = planFacade(TL, TR, { ...FACADE_DEFAULTS, margin: 2, bottom: 4 }, DAY)
    expect(p.left).toBe(-2); expect(p.right).toBeCloseTo(p.width + 2, 6); expect(p.bottom).toBe(4)
    expect(Math.min(...p.photos.map((x) => x.z)) - p.frame[1] / 2).toBeCloseTo(4, 6)
    expect(p.photos.every((x) => x.pitch === 0)).toBe(true)
  })
  it('cover: frames reach both ends and overlap by at least 20 %', () => {
    const c = cover(0, 10, 3)
    expect(c[0]).toBeCloseTo(1.5, 9); expect(c.at(-1)).toBeCloseTo(8.5, 9)
    for (let i = 1; i < c.length; i++) expect(c[i]! - c[i - 1]!).toBeLessThanOrEqual(3 * 0.8 + 1e-9)
    expect(cover(0, 2, 3)).toEqual([1])
  })
})
