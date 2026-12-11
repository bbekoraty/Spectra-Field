/*
 * How far the lines in a photo are turned from its edges: the tile joints of a close-up photo run along and across
 * the frame when the aircraft faced exactly up the slope. Edge directions are averaged four-fold (so lines along and
 * across count the same), weighted by edge strength; random texture cancels out.
 *
 * The angle is clockwise as seen on the photo, degrees, between −45° and 45°. When the features look turned clockwise
 * by α, the aircraft faced α too far anticlockwise: the route's heading trim should grow by α.
 */
export interface Gray { width: number; height: number; data: ArrayLike<number> }   // one value per pixel

export function lineAngle(img: Gray): { angle: number; strength: number } {
  const { width: w, height: h, data } = img
  let C = 0, S = 0, E = 0
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      const gx = data[i - w + 1]! + 2 * data[i + 1]! + data[i + w + 1]! - data[i - w - 1]! - 2 * data[i - 1]! - data[i + w - 1]!
      const gy = data[i + w - 1]! + 2 * data[i + w]! + data[i + w + 1]! - data[i - w - 1]! - 2 * data[i - w]! - data[i - w + 1]!
      const m2 = gx * gx + gy * gy
      if (m2 < 1) continue
      // cos 4φ and sin 4φ from the gradient direction φ, without trigonometry
      const c2 = (gx * gx - gy * gy) / m2, s2 = (2 * gx * gy) / m2
      C += m2 * (c2 * c2 - s2 * s2); S += m2 * (2 * s2 * c2); E += m2
    }
  }
  if (E === 0) return { angle: 0, strength: 0 }
  return { angle: (Math.atan2(S, C) * 45) / Math.PI, strength: Math.hypot(C, S) / E }
}

/** the angle of one photo, read at about 800 px across */
export async function photoAngle(file: Blob): Promise<{ angle: number; strength: number }> {
  const probe = await createImageBitmap(file)
  const k = Math.min(1, 800 / probe.width)
  const w = Math.round(probe.width * k), h = Math.round(probe.height * k)
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.drawImage(probe, 0, 0, w, h)
  probe.close()
  const rgba = g.getImageData(0, 0, w, h).data
  const gray = new Float32Array(w * h)
  for (let i = 0; i < w * h; i++) gray[i] = 0.299 * rgba[i * 4]! + 0.587 * rgba[i * 4 + 1]! + 0.114 * rgba[i * 4 + 2]!
  return lineAngle({ width: w, height: h, data: gray })
}

/** median and spread of several photos' angles */
export function combine(angles: number[]): { angle: number; spread: number } {
  const a = [...angles].sort((x, y) => x - y)
  const mid = a.length % 2 ? a[(a.length - 1) / 2]! : (a[a.length / 2 - 1]! + a[a.length / 2]!) / 2
  return { angle: mid, spread: a.length > 1 ? a[a.length - 1]! - a[0]! : 0 }
}
