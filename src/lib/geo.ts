/** [west, south, east, north] of a GeoJSON geometry */
export function bboxOf(g: GeoJSON.Geometry | null): [number, number, number, number] | null {
  if (!g) return null
  const pts: number[][] = []
  const walk = (c: unknown): void => { if (Array.isArray(c) && typeof c[0] === 'number') pts.push(c as number[]); else if (Array.isArray(c)) c.forEach(walk) }
  if (g.type === 'GeometryCollection') g.geometries.forEach((x) => { const b = bboxOf(x); if (b) pts.push([b[0], b[1]], [b[2], b[3]]) })
  else walk((g as { coordinates: unknown }).coordinates)
  if (!pts.length) return null
  const xs = pts.map((p) => p[0]!), ys = pts.map((p) => p[1]!)
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}
export const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—')
export const fmtDay = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—')

// ---- measuring on the ground ---------------------------------------------------------------------------------------
const R = 6371008.8
const rad = (d: number) => (d * Math.PI) / 180
export type LonLat = [number, number]
/** metres between two points */
export function distanceM(a: LonLat, b: LonLat): number {
  const dLat = rad(b[1] - a[1]), dLon = rad(b[0] - a[0])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}
export const pathM = (p: LonLat[]) => p.slice(1).reduce((s, x, i) => s + distanceM(p[i]!, x), 0)
/** square metres inside a ring (closed for you) */
export function areaM2(p: LonLat[]): number {
  if (p.length < 3) return 0
  let s = 0
  for (let i = 0; i < p.length; i++) {
    const a = p[i]!, b = p[(i + 1) % p.length]!
    s += rad(b[0] - a[0]) * (2 + Math.sin(rad(a[1])) + Math.sin(rad(b[1])))
  }
  return Math.abs((s * R * R) / 2)
}
export const fmtM = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${m.toFixed(m < 100 ? 1 : 0)} m`)
/** Thai land units: 1 rai = 1600 m², 1 ngan = 400 m², 1 square wa = 4 m² */
export function rai(m2: number): string {
  const wa = Math.round(m2 / 4)
  return `${Math.floor(wa / 400)}-${Math.floor((wa % 400) / 100)}-${wa % 100}`
}
export const fmtClock = (d: Date | null) => (d ? d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false }) : '—')
