import { describe, expect, it } from 'vitest'
import { combine, lineAngle } from './tileAngle'

/** tiles: joints along (every 60 px) and across (every 90 px) the frame, turned clockwise by `deg`, with noise */
function tiles(deg: number, w = 400, h = 300): { width: number; height: number; data: Float32Array } {
  const a = (deg * Math.PI) / 180, data = new Float32Array(w * h)
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const xr = x * Math.cos(a) + y * Math.sin(a), yr = -x * Math.sin(a) + y * Math.cos(a)   // back to the tile's own axes
    // joints with soft edges, as a lens draws them
    const dx = Math.abs((((xr % 60) + 60) % 60) - 30) - 28, dy = Math.abs((((yr % 90) + 90) % 90) - 45) - 42.5
    const j = Math.max(1 / (1 + Math.exp(-dx * 1.5)), 1 / (1 + Math.exp(-dy * 1.5)))
    data[y * w + x] = 180 - 140 * j + rnd() * 30
  }
  return { width: w, height: h, data }
}

describe('the angle of tile joints in a photo', () => {
  it('is zero when the joints run along the frame', () => {
    expect(lineAngle(tiles(0)).angle).toBeCloseTo(0, 1)
  })
  it('reads a clockwise turn as positive and an anticlockwise one as negative', () => {
    for (const d of [0.7, 1.5, 3, -2, -4.5]) expect(lineAngle(tiles(d)).angle).toBeCloseTo(d, 0)
    expect(Math.abs(lineAngle(tiles(1.5)).angle - 1.5)).toBeLessThan(0.25)
  })
  it('has a strength near zero for noise alone', () => {
    const w = 200, h = 150, data = new Float32Array(w * h)
    let seed = 3
    for (let i = 0; i < data.length; i++) data[i] = ((seed = (seed * 16807) % 2147483647) / 2147483647) * 255
    expect(lineAngle({ width: w, height: h, data }).strength).toBeLessThan(0.1)
    expect(lineAngle(tiles(1)).strength).toBeGreaterThan(0.3)
  })
  it('takes the median of several photos', () => {
    expect(combine([1.2, 0.9, 1.4])).toEqual({ angle: 1.2, spread: expect.closeTo(0.5, 6) })
  })
})
