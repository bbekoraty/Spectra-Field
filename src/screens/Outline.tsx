export interface Callout { at: [number, number]; a: string; b?: string }

/** The asset's outline drawn to scale (works offline, no map needed), with hairline callouts for positions worth pointing at. */
export function Outline({ geom, callouts = [], sun }: { geom: GeoJSON.Geometry | null; callouts?: Callout[]; sun?: { azimuth: number; elevation: number } | null }) {
  const W = 400, H = 240, PADX = 70, PADY = 54
  const rings: number[][][] = []
  const collect = (g: GeoJSON.Geometry) => {
    if (g.type === 'Polygon') rings.push(...(g.coordinates as number[][][]))
    else if (g.type === 'MultiPolygon') (g.coordinates as number[][][][]).forEach((p) => rings.push(...p))
    else if (g.type === 'Point') rings.push([g.coordinates as number[]])
  }
  if (geom) collect(geom)
  const all = [...rings.flat(), ...callouts.map((c) => c.at)]
  let body = null
  if (all.length) {
    const lat0 = all.reduce((s, p) => s + p[1]!, 0) / all.length
    const kx = 111320 * Math.cos((lat0 * Math.PI) / 180), ky = 110540
    const xs = all.map((p) => p[0]! * kx), ys = all.map((p) => p[1]! * ky)
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys)
    const bw = W - PADX * 2, bh = H - PADY * 2
    const s = Math.min(bw / Math.max(maxX - minX, 1), bh / Math.max(maxY - minY, 1), bw / 20)
    const ox = PADX + (bw - (maxX - minX) * s) / 2, oy = PADY + (bh - (maxY - minY) * s) / 2
    const P = (p: number[]) => [ox + (p[0]! * kx - minX) * s, H - (oy + (p[1]! * ky - minY) * s)] as const
    const nice = [5, 10, 20, 25, 50, 100, 200, 500, 1000].find((m) => m * s > 44) ?? 1000
    const shapes = rings.filter((r) => r.length > 1)
    const dots = rings.filter((r) => r.length === 1)
    body = <>
      {shapes.length > 0 && <path d={shapes.map((r) => r.map((p, i) => `${i ? 'L' : 'M'}${P(p).map((v) => v.toFixed(1)).join(' ')}`).join(' ') + 'Z').join(' ')}
        fill="rgba(79,91,255,.1)" stroke="#4f5bff" strokeWidth={1.6} strokeLinejoin="round" fillRule="evenodd" />}
      {dots.map((r, i) => { const [x, y] = P(r[0]!); return <g key={i}><circle cx={x} cy={y} r={9} fill="rgba(79,91,255,.14)" /><circle cx={x} cy={y} r={3.5} fill="#4f5bff" /></g> })}
      {callouts.slice(0, 3).map((c, i) => {
        const [x, y] = P(c.at)
        const right = x >= W / 2, up = i % 2 === 0
        const ex = x + (right ? 22 : -22), ey = y + (up ? -26 : 26), tx = ex + (right ? 30 : -30)
        return (
          <g key={i}>
            <circle cx={x} cy={y} r={7} fill="none" stroke="#171918" strokeOpacity={0.25} />
            <circle cx={x} cy={y} r={3} fill="#171918" />
            <path className="draw" pathLength={1} d={`M${x} ${y} L${ex} ${ey} H${tx}`} fill="none" stroke="#171918" strokeWidth={0.8} />
            <g className="lab" textAnchor={right ? 'start' : 'end'}>
              <text x={tx + (right ? 5 : -5)} y={ey - 1} fontSize={10.5} fontWeight={500} fill="#171918">{c.a}</text>
              {c.b && <text x={tx + (right ? 5 : -5)} y={ey + 11} fontSize={8.5} fill="#5d615f" fontFamily="var(--mono)">{c.b}</text>}
            </g>
          </g>
        )
      })}
      <g transform={`translate(${W - 18 - nice * s} ${H - 22})`} stroke="#171918" strokeWidth={0.8}>
        <path d={`M0 -3 V3 M0 0 H${nice * s} M${nice * s} -3 V3`} fill="none" />
        <text x={nice * s / 2} y={-6} fontSize={8.5} textAnchor="middle" fill="#5d615f" stroke="none" fontFamily="var(--mono)">{nice} m</text>
      </g>
    </>
  }
  // north is up on the drawing, so the sun can be shown where it stands, with the way shadows fall
  let rose = null
  if (sun && sun.elevation > 0) {
    const cx = W - 40, cy = 44, r = 20, a = (sun.azimuth * Math.PI) / 180
    const len = Math.min(r - 3, 6 + 7 / Math.max(Math.tan((sun.elevation * Math.PI) / 180), 0.4))
    rose = (
      <g>
        <circle cx={cx} cy={cy} r={r} fill="rgba(255,255,255,.7)" stroke="#171918" strokeOpacity={0.18} />
        <text x={cx} y={cy - r - 5} textAnchor="middle" fontSize={9} fontWeight={600} fill="#171918">N</text>
        <path d={`M${cx} ${cy}L${cx - len * Math.sin(a)} ${cy + len * Math.cos(a)}`} stroke="#171918" strokeOpacity={0.3} strokeWidth={4} strokeLinecap="round" />
        <circle cx={cx} cy={cy} r={2.2} fill="#171918" />
        <circle cx={cx + r * Math.sin(a)} cy={cy - r * Math.cos(a)} r={5} fill="#f2884b" stroke="#fff" strokeWidth={1.5} />
      </g>
    )
  }
  return <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">{body}{rose}</svg>
}
