import { describe, expect, it } from 'vitest'
import type { PhotoMeta } from './photoMeta'
import { FACADE_DEFAULTS, facadeKmz, planFacade } from './facadeRoute'
import { judge, laplaceVar, matchPhotos, readRouteKmz, retakeKmz, retakePlan, type FlownPhoto } from './flightCheck'
import { toLonLat } from './roofRoute'

const DAY = new Date('2026-12-11T18:00:00+07:00')
const photo = (o: Partial<PhotoMeta>): PhotoMeta => ({
  lat: null, lon: null, absAlt: null, relAlt: null, gimbalYaw: null, gimbalPitch: null, gimbalRoll: 0, flightYaw: null,
  lrfDistance: null, lrfAbsAlt: null, lrfOk: true, lrfLat: null, lrfLon: null, rtkFlag: 50, imageSource: 'WideCamera', model: 'M4T',
  takenAt: '2026-12-11T17:39:44+07:00', focal35: 24, width: 4032, height: 3024, ...o,
})
// the wall of 11 Dec 2026 (real M4T values): its two top corners from one stand point
const TL = photo({ lat: 14.018395355, lon: 100.765877939, absAlt: -22.621, relAlt: 4.418, lrfLat: 14.0184735, lrfLon: 100.7660105, lrfAbsAlt: -19.4 })
const TR = photo({ lat: 14.01839391, lon: 100.765878213, absAlt: -22.644, relAlt: 4.397, lrfLat: 14.0183315, lrfLon: 100.7660026, lrfAbsAlt: -19.4 })
const plan = planFacade([TL, TR], FACADE_DEFAULTS, DAY)
const route = readRouteKmz(facadeKmz(plan, FACADE_DEFAULTS)[0]!)

/** the photos the flight would bring back: one per photo slot, where the route put the aircraft (± a few cm) */
function flown(skip: Set<number> = new Set(), named = false): FlownPhoto[] {
  const out: FlownPhoto[] = []
  let n = 0
  route.points.forEach((p, i) => p.pitches.forEach((pitch, k) => {
    const j = n++
    if (skip.has(j)) return
    const jig = ((j * 37) % 7 - 3) / 100
    const [lon, lat] = toLonLat(p.lat, p.lon, [jig, -jig])
    out.push({ name: named ? `DJI_20261212_${String(j).padStart(4, '0')}_V_${p.tags[k]}.JPG` : `DJI_${String(j).padStart(4, '0')}_V.JPG`, lat, lon, relAlt: p.height + jig, pitch, sharp: 100 + (j % 5), angle: 0.3, strength: 0.4 })
    void i
  }))
  return out
}

describe('reading a route back', () => {
  it('gets every point, height and photo of the wall route', () => {
    expect(route.points.length).toBe(plan.shots.length)
    expect(route.photos).toBe(plan.photos.length)
    expect(route.travel).toBe(plan.travel)
    expect(route.lens.focal35).toBe(168)
    route.points.forEach((p, i) => { expect(p.height).toBeCloseTo(plan.shots[i]!.height, 2); expect(p.pitches.length).toBe(1 + (plan.shots[i]!.more?.length ?? 0)) })
  })
  it('refuses a file this app did not write', () => {
    expect(() => readRouteKmz(new Uint8Array([1, 2, 3]))).toThrow('not-ours')
  })
})

describe('matching the photos', () => {
  it('by where they were taken', () => {
    const ph = flown()
    const { slots, unmatched } = matchPhotos(route, ph)
    expect(unmatched).toEqual([])
    expect(slots.every((s, i) => s.photo === i)).toBe(true)
  })
  it('by the file suffix when the name has it, even with no position', () => {
    const ph = flown(new Set(), true).map((p) => ({ ...p, lat: null, lon: null }))
    const { slots } = matchPhotos(route, ph)
    expect(slots.every((s, i) => s.photo === i)).toBe(true)
  })
  it('a photo far from every point is left out', () => {
    const ph = [...flown(), { name: 'x.JPG', lat: TL.lat, lon: TL.lon, relAlt: 30, pitch: 0 }]
    expect(matchPhotos(route, ph).unmatched).toEqual([ph.length - 1])
  })
})

describe('the verdicts and the retake', () => {
  const missing = new Set([3, 17]), ph = flown(missing)
  ph[10] = { ...ph[10]!, sharp: 20 }          // soft
  ph[20] = { ...ph[20]!, angle: 4.2 }         // turned
  const c = judge(route, ph)
  it('finds the missing, the soft and the turned', () => {
    expect(c.verdicts.filter((v) => v === 'missing').length).toBe(2)
    expect(c.verdicts[3]).toBe('missing'); expect(c.verdicts[17]).toBe('missing')
    const soft = c.slots.findIndex((s) => s.photo === 10), turned = c.slots.findIndex((s) => s.photo === 20)
    expect(c.verdicts[soft]).toBe('soft'); expect(c.verdicts[turned]).toBe('turned')
    expect(c.verdicts.filter((v) => v === 'ok').length).toBe(c.slots.length - 4)
  })
  it('flies only those points again, with the same names and heights', () => {
    const again = new Set(c.slots.filter((_, i) => c.verdicts[i] === 'missing' || c.verdicts[i] === 'soft').map((s) => s.point))
    const p = retakePlan(route, again)
    expect(p.kept.length).toBe(again.size)
    const back = readRouteKmz(retakeKmz(route, again)[0]!)
    expect(back.points.length).toBe(again.size)
    back.points.forEach((q, n) => {
      const o = route.points[p.kept[n]!]!
      expect(q.height).toBeCloseTo(o.height, 2); expect(q.tags).toEqual(o.tags); expect(q.pitches).toEqual(o.pitches)
      expect(q.lat).toBeCloseTo(o.lat, 8); expect(q.lon).toBeCloseTo(o.lon, 8)
    })
    expect(back.travel).toBe(route.travel)
    expect(() => retakeKmz(route, new Set())).toThrow('empty')
  })
})

describe('sharpness', () => {
  it('a smeared picture scores far lower', () => {
    const N = 64, sharp = new Float32Array(N * N), soft = new Float32Array(N * N)
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) sharp[y * N + x] = ((x >> 2) + (y >> 2)) % 2 ? 200 : 40
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0, n = 0; for (let d = -3; d <= 3; d++) { const xx = Math.min(N - 1, Math.max(0, x + d)); s += sharp[y * N + xx]!; n++ } soft[y * N + x] = s / n }
    expect(laplaceVar(soft, N, N)).toBeLessThan(0.5 * laplaceVar(sharp, N, N))
  })
})
