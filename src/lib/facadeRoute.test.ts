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
  const p = planFacade([TL, TR], FACADE_DEFAULTS, DAY)
  it('reads the width, the top and the facing direction', () => {
    expect(p.blocks).toEqual([])
    expect(p.width).toBeCloseTo(15.73, 1)
    expect(p.spots[0]!.z).toBeCloseTo(7.64, 1)
    expect(p.spots[1]!.z).toBeCloseTo(7.64, 1)
    expect(p.heading).toBeCloseTo(93.1, 0)          // the aircraft stood west of the wall, looking east
  })
  it('gives the same wall from the other stand point, and whichever photo comes first', () => {
    const q = planFacade([TL2, TR2], FACADE_DEFAULTS, DAY)
    expect(Math.abs(q.width - p.width)).toBeLessThan(0.15)
    expect(Math.abs(q.heading - p.heading)).toBeLessThan(0.5)
    const r = planFacade([TR, TL], FACADE_DEFAULTS, DAY)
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
    expect(Math.max(...p.photos.map((x) => x.z)) + fh / 2).toBeCloseTo(Math.max(p.spots[0]!.z, p.spots[1]!.z) + 0.5, 6)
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

describe('a gable: a third photo aimed at the apex', () => {
  // the same wall with an apex 4 m above the eave corners, half-way along, aimed from the same stand point
  const mid = toLonLat(TL.lrfLat!, TL.lrfLon!, [0.5 * toXY(TL.lrfLat!, TL.lrfLon!, TR.lrfLat!, TR.lrfLon!)[0], 0.5 * toXY(TL.lrfLat!, TL.lrfLon!, TR.lrfLat!, TR.lrfLon!)[1]])
  const APEX = photo({ ...TL, lrfLon: mid[0], lrfLat: mid[1], lrfAbsAlt: -15.4 })
  const s = { ...FACADE_DEFAULTS, margin: 0 }
  const flat = planFacade([TL, TR], s, DAY), p = planFacade([TL, APEX, TR], s, DAY)
  it('takes the spots from left to right whatever the order of the photos', () => {
    expect(p.blocks).toEqual([])
    expect(p.width).toBeCloseTo(flat.width, 6)
    expect(p.heading).toBeCloseTo(flat.heading, 6)
    expect(p.spots.map((x) => Math.round(x.z))).toEqual([8, 12, 8])
    expect(p.spots[1]!.u).toBeCloseTo(p.width / 2, 2)
    const q = planFacade([APEX, TR, TL], s, DAY)
    expect(q.spots.map((x) => x.n)).toEqual([2, 0, 1])
    expect(q.photos.length).toBe(p.photos.length)
    expect(p.top).toBeCloseTo(11.64, 1)
  })
  it('flies the triangle too, with short rows near the apex and nothing beside it', () => {
    expect(p.photos.length).toBeGreaterThan(flat.photos.length)
    const edgeAt = (u: number) => { const h = p.width / 2, t = Math.min(1, Math.max(0, u <= h ? u / h : (p.width - u) / h)); return p.spots[0]!.z + t * (p.spots[1]!.z - p.spots[0]!.z) }
    const [fw, fh] = p.frame
    for (const x of p.photos) {
      // some of the wall is in every frame …
      const best = Math.max(edgeAt(x.u - fw / 2), edgeAt(x.u + fw / 2), x.u - fw / 2 < p.width / 2 && x.u + fw / 2 > p.width / 2 ? p.spots[1]!.z : -1e9)
      expect(x.z - fh / 2).toBeLessThan(best + 0.1)
    }
    // … and every spot of the wall is in some frame
    for (let u = 0.05; u < p.width; u += 0.37) for (let z = 0.05; z < edgeAt(u); z += 0.29) {
      expect(p.photos.some((x) => Math.abs(x.u - u) <= x.half[0] + 1e-6 && Math.abs(x.z - z) <= x.half[1] + 1e-6), `u ${u.toFixed(2)} z ${z.toFixed(2)}`).toBe(true)
    }
    const perRow = new Map<number, number>()
    for (const x of p.photos) perRow.set(x.row, (perRow.get(x.row) ?? 0) + 1)
    expect(perRow.get(0)!).toBeLessThan(perRow.get(p.rows - 1)!)
    // rows still go left → right, then right → left
    const top = p.shots.filter((x) => x.row === 0), next = p.shots.filter((x) => x.row === 1)
    expect(top.at(-1)!.u).toBeGreaterThan(top[0]!.u); expect(next.at(-1)!.u).toBeLessThan(next[0]!.u)
  })
  it('a top that slopes from one corner to the other is followed', () => {
    const q = planFacade([TL, { ...TR, lrfAbsAlt: -22.4 }], s, DAY)
    expect(q.warns).toContain('uneven')
    const right = q.photos.filter((x) => x.u > q.width - 1.5), leftSide = q.photos.filter((x) => x.u < 1.5)
    expect(Math.max(...right.map((x) => x.z))).toBeLessThan(Math.max(...leftSide.map((x) => x.z)) - 0.8)
  })
  it('a spot well off the wall\'s line is flagged', () => {
    const off = toLonLat(mid[1], mid[0], [1.2, 0])
    expect(planFacade([TL, { ...APEX, lrfLon: off[0], lrfLat: off[1] }, TR], s, DAY).warns).toContain('off-wall')
    expect(p.warns).not.toContain('off-wall')
  })
})

describe('limits', () => {
  it('no route without an RTK fix or the laser', () => {
    expect(planFacade([TL, { ...TR, rtkFlag: 16 }], FACADE_DEFAULTS, DAY).blocks).toContain('no-rtk')
    // allowed on purpose: a warning, and 8 m from the wall instead of 5
    const free = planFacade([TL, { ...TR, rtkFlag: 16 }], { ...FACADE_DEFAULTS, noRtk: true }, DAY)
    expect(free.blocks).toEqual([]); expect(free.warns).toContain('no-rtk'); expect(free.shots.length).toBeGreaterThan(0)
    expect(planFacade([TL, { ...TR, rtkFlag: 16 }], { ...FACADE_DEFAULTS, noRtk: true, distance: 7 }, DAY).blocks).toContain('clearance')
    expect(planFacade([TL, { ...TR, rtkFlag: 16 }], { ...FACADE_DEFAULTS, noRtk: true, distance: 9, proud: 1.5 }, DAY).blocks).toContain('clearance')
    // with a fix the switch changes nothing
    expect(planFacade([TL, TR], { ...FACADE_DEFAULTS, noRtk: true, distance: 5 }, DAY).blocks).toEqual([])
    expect(planFacade([{ ...TL, lrfOk: false }, TR], FACADE_DEFAULTS, DAY).blocks).toContain('no-laser')
    expect(() => facadeKmz(planFacade([TL, { ...TR, rtkFlag: 16 }], FACADE_DEFAULTS, DAY), FACADE_DEFAULTS)).toThrow()
  })
  it('5 m from whatever sticks out most', () => {
    expect(planFacade([TL, TR], { ...FACADE_DEFAULTS, distance: 5 }, DAY).blocks).toEqual([])
    expect(planFacade([TL, TR], { ...FACADE_DEFAULTS, distance: 5.5, proud: 1 }, DAY).blocks).toContain('clearance')
    expect(planFacade([TL, TR], { ...FACADE_DEFAULTS, distance: 4 }, DAY).blocks).toContain('clearance')
  })
  it('the lowest flying height cannot go under the fixed minimum', () => {
    const p = planFacade([TL, TR], { ...FACADE_DEFAULTS, floor: 0.5 }, DAY)
    expect(p.heightMin).toBe(MIN_FLOOR)
  })
  it('travel height 2 m above the route', () => {
    const p = planFacade([TL, TR], FACADE_DEFAULTS, DAY)
    expect(p.travel).toBeGreaterThanOrEqual(p.height + 2)
    expect(planFacade([TL, TR], { ...FACADE_DEFAULTS, travel: Math.floor(p.height) }, DAY).blocks).toContain('travel')
  })
  it('photos from the two sides of the wall, or of one spot, are refused', () => {
    expect(planFacade([TL, { ...TR, lon: 100.7661 }], FACADE_DEFAULTS, DAY).blocks).toContain('sides')
    expect(planFacade([TL, { ...TL }], FACADE_DEFAULTS, DAY).blocks).toContain('same-spot')
    expect(planFacade([TL, { ...TR, relAlt: 9 }], FACADE_DEFAULTS, DAY).blocks).toContain('takeoff')
  })
  it('more than 150 points are cut into files', () => {
    const s = { ...FACADE_DEFAULTS, distance: 5 }, p = planFacade([TL, TR], s, DAY)
    expect(p.shots.length).toBeGreaterThan(150)
    expect(p.warns).toContain('parts')
    const files = facadeKmz(p, s)
    expect(files.length).toBe(Math.ceil(p.shots.length / 150))
    const count = files.map((f) => (strFromU8(unzipSync(f)['wpmz/waylines.wpml']!).match(/<Placemark>/g) ?? []).length)
    expect(Math.max(...count)).toBeLessThanOrEqual(150)
    expect(count.reduce((x, y) => x + y, 0)).toBe(p.shots.length)
  })
  it('a wider margin and a higher bottom change what is covered', () => {
    const p = planFacade([TL, TR], { ...FACADE_DEFAULTS, margin: 2, bottom: 4 }, DAY)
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
