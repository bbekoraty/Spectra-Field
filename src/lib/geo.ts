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
