import { ChevronLeft, ChevronRight, Download, Pause, Play, X as Close } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useLang, useT, type Key } from '../../lib/i18n'
import { HOVER_S, LENSES, MANUAL_WAIT_S, toPhoto, type Camera, type RoofRoute, type Settings, type Warn } from '../../lib/roofRoute'
import { compass } from './SunTool'

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/**
 * The flight, looked at before the file is written: from above on the overview photo, and from the side along the
 * slope with every height to scale. Step through the points or let it play; the route is exported from here only.
 */
export function RoofPreview({ route, cam, s, photo, size, warns, busy, saved, error, onExport, onClose }: {
  route: RoofRoute; cam: Camera; s: Settings; photo: string; size: [number, number]; warns: Array<[Warn, Key]>
  busy: boolean; saved: string | null; error: string | null; onExport(): void; onClose(): void
}) {
  const t = useT()
  const th = useLang() === 'th'
  const [i, setI] = useState(0)
  const [play, setPlay] = useState(false)
  // the photos in flying order, face after face; the climbs between faces are drawn but not stepped through
  const steps = route.shots.map((x, n) => ({ x, n })).filter(({ x }) => !x.transit)
  const N = steps.length
  const stepOf = new Map(steps.map(({ x }, n) => [`${x.face}:${x.shot}`, n]))
  useEffect(() => {
    if (!play) return
    const id = setInterval(() => setI((x) => { if (x >= N - 1) { setPlay(false); return x } return x + 1 }), 550)
    return () => clearInterval(id)
  }, [play, N])
  const step = steps[Math.min(i, N - 1)]!
  const plan = route.faces[step.x.face]!, cur = plan.shots[step.x.shot]!
  const many = route.faces.length > 1
  const part = route.parts.findIndex(([a, b]) => step.n >= a && step.n < b)
  const lens = LENSES.find((l) => l.key === s.lens)!
  const [W, H] = size, k = W / 400
  const P = (g: [number, number, number?]) => toPhoto(cam, g as [number, number, number]).map((v) => v.toFixed(0)).join(' ')

  // ---- the side view: metres up the slope (on the plan) against height above take-off, both to the same scale ----
  const rows = [...new Map(plan.shots.map((x) => [x.row, x])).values()]
  const flat = s.pitch == null
  const roofAt = (v: number) => (flat ? plan.roofLevel : plan.eave.height + ((v - plan.eave.v) / Math.max(plan.ridge.v - plan.eave.v, 1e-6)) * (plan.ridge.height - plan.eave.height))
  const x0 = Math.min(plan.eave.v, ...rows.map((r) => r.vAt)) - 1.5, x1 = plan.ridge.v + 1.5
  const y0 = Math.min(0, plan.eave.height) - 0.8, y1 = plan.travel + 1.5
  const SW = 340, SH = 220, PADL = 8, PADR = 118
  const sc = Math.min((SW - PADL - PADR) / (x1 - x0), (SH - 16) / (y1 - y0))
  const X = (v: number) => PADL + (SW - PADL - PADR - (x1 - x0) * sc) / 2 + (v - x0) * sc, Y = (h: number) => SH - 8 - (h - y0) * sc
  const fv = (plan.frame[1] * Math.cos(((s.pitch ?? 0) * Math.PI) / 180)) / 2
  const label = (h: number, text: string, strong = false) => <text x={SW - PADR + 8} y={Y(h) + 3.5} fontSize={12} fill={strong ? '#171918' : '#5d615f'} fontWeight={strong ? 600 : 400}>{text}</text>
  return (
    <div className="preview" role="dialog" aria-label={t('rrPreview')}>
      <header className="previewTop">
        <h2 className="grow">{t('rrPreview')}</h2>
        <button className="rbtn" aria-label={t('back')} onClick={onClose}><Close size={20} /></button>
      </header>
      <div className="previewBody">
        <section className="stage photoStage previewPhoto">
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label={t('rrFromAbove')}>
            <image href={photo} width={W} height={H} />
            {route.faces.map((f, fi) => <g key={fi} opacity={fi === step.x.face ? 1 : 0.7}>
              {f.courses.map((c, n) => <path key={`c${n}`} d={`M${P(c[0])}L${P(c[1])}`} stroke="#ffd60a" strokeOpacity={0.8} strokeWidth={1 * k} strokeDasharray={`${4 * k} ${3 * k}`} />)}
              <path d={`M${f.face.map(P).join('L')}Z`} fill="none" stroke="#4f5bff" strokeWidth={1.6 * k} strokeDasharray={`${6 * k} ${4 * k}`} />
              {f.shots.map((x, n) => { const g = stepOf.get(`${fi}:${n}`)!; return <path key={n} d={`M${x.frame.map(P).join('L')}Z`} fill={g < i ? 'rgba(242,136,75,.22)' : 'rgba(255,255,255,.06)'} stroke="#fff" strokeOpacity={g === i ? 0 : 0.8} strokeWidth={1 * k} /> })}
              <path d={`M${f.shots.map((x) => P(x.target)).join('L')}`} fill="none" stroke="#fff" strokeOpacity={0.55} strokeWidth={1.4 * k} strokeLinejoin="round" />
              {f.shots.map((x, n) => { const g = stepOf.get(`${fi}:${n}`)!, [px, py] = toPhoto(cam, x.target); return <circle key={n} cx={px} cy={py} r={3.2 * k} fill={g <= i ? '#f2884b' : '#fff'} /> })}
              {many && f.shots.length > 0 && (() => { const c = f.face.reduce((a, q) => [a[0] + q[0] / 4, a[1] + q[1] / 4, a[2] + q[2] / 4], [0, 0, 0]); const [px, py] = toPhoto(cam, c as [number, number, number]); return <g><circle cx={px} cy={py} r={13 * k} fill="#4f5bff" stroke="#fff" strokeWidth={1.6 * k} /><text x={px} y={py + 4.5 * k} textAnchor="middle" fontSize={12 * k} fontWeight={600} fill="#fff">{fi + 1}</text></g> })()}
            </g>)}
            {/* from one face to the next: up to the travel height, across, down */}
            {route.faces.slice(1).map((f, n) => { const a = route.faces.slice(0, n + 1).reverse().find((x) => x.shots.length)?.shots.at(-1), b = f.shots[0]; return a && b ? <path key={n} d={`M${P(a.target)}L${P(b.target)}`} stroke="#8088ff" strokeWidth={1.6 * k} strokeDasharray={`${3 * k} ${4 * k}`} fill="none" /> : null })}
            {i > 0 && (() => { const done = steps.slice(0, i + 1); const runs: string[] = []; let run: string[] = [], face = -1
              for (const { x } of done) { if (x.face !== face && run.length) { runs.push(run.join('L')); run = [] } face = x.face; run.push(P(route.faces[x.face]!.shots[x.shot]!.target)) }
              runs.push(run.join('L'))
              return runs.map((r, n) => <path key={n} d={`M${r}`} fill="none" stroke="#f2884b" strokeWidth={2.2 * k} strokeLinejoin="round" />) })()}
            <path d={`M${cur.frame.map(P).join('L')}Z`} fill="rgba(242,136,75,.28)" stroke="#f2884b" strokeWidth={2.4 * k} />
            {(() => { const [px, py] = toPhoto(cam, cur.target); return <g><circle cx={px} cy={py} r={10 * k} fill="#171918" stroke="#fff" strokeWidth={1.6 * k} /><text x={px} y={py + 3.6 * k} textAnchor="middle" fontSize={9.5 * k} fontWeight={600} fill="#fff">{i + 1}</text></g> })()}
          </svg>
          <div className="heroTop"><span className="pill ink">{t('rrFromAbove')}</span></div>
        </section>
        <div className="previewSide">
          <section className="stage sideStage">
            <svg viewBox={`0 0 ${SW} ${SH}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label={t('rrFromSide')}>
              <path d={`M${PADL} ${Y(0)}H${SW - PADR}`} stroke="#171918" strokeOpacity={0.35} strokeWidth={1} />
              <path d={`M${PADL} ${Y(plan.travel)}H${SW - PADR}`} stroke="#4f5bff" strokeWidth={1} strokeDasharray="5 4" />
              {flat && s.topAbove > 0 && <path d={`M${X(plan.eave.v)} ${Y(plan.roofLevel + s.topAbove)}H${X(plan.ridge.v)}`} stroke="#e5484d" strokeWidth={1} strokeDasharray="3 3" />}
              {/* the roof face, from the eave to the ridge */}
              <path d={`M${X(plan.eave.v)} ${Y(roofAt(plan.eave.v))}L${X(plan.ridge.v)} ${Y(roofAt(plan.ridge.v))}`} stroke="#171918" strokeWidth={3.5} strokeLinecap="round" />
              <path d={`M${X(plan.eave.v)} ${Y(roofAt(plan.eave.v))}V${Y(0)}M${X(plan.ridge.v)} ${Y(roofAt(plan.ridge.v))}V${Y(0)}`} stroke="#171918" strokeOpacity={0.2} strokeWidth={1} />
              {rows.map((r) => <g key={r.row} opacity={r.row === cur.row ? 1 : 0.45}>
                <path d={`M${X(r.vAt)} ${Y(r.height)}L${X(r.v)} ${Y(plan.roofLevel + r.target[2])}`} stroke={r.row === cur.row ? '#f2884b' : '#5d615f'} strokeWidth={r.row === cur.row ? 1.6 : 1} />
                <circle cx={X(r.vAt)} cy={Y(r.height)} r={r.row === cur.row ? 6 : 4} fill={r.row === cur.row ? '#f2884b' : '#5d615f'} stroke="#fff" strokeWidth={1.5} />
              </g>)}
              {/* what the current photo covers on the roof */}
              <path d={`M${X(cur.v - fv)} ${Y(roofAt(cur.v - fv))}L${X(cur.v + fv)} ${Y(roofAt(cur.v + fv))}`} stroke="#f2884b" strokeWidth={5} strokeLinecap="round" />
              {label(plan.travel, `${t('rrTravel')} ${plan.travel.toFixed(0)} m`)}
              {Math.abs(Y(cur.height) - Y(plan.travel)) > 15 && label(cur.height, `${cur.height.toFixed(1)} m`, true)}
              {Math.abs(Y(plan.ridge.height) - Y(cur.height)) > 15 && Math.abs(Y(plan.ridge.height) - Y(0)) > 15 && Math.abs(Y(plan.ridge.height) - Y(plan.travel)) > 15 && label(plan.ridge.height, `${t('rrRidge')} ${plan.ridge.height.toFixed(1)} m`)}
              {label(0, `${t('rrTakeoff')} 0 m`)}
              <text x={X(plan.eave.v) - 2} y={Y(0) + 12} textAnchor="end" fontSize={11} fill="#5d615f">{t('rrEave')}</text>
              <text x={X(plan.ridge.v) + 2} y={Y(0) + 12} textAnchor="start" fontSize={11} fill="#5d615f">{t('rrRidge')}</text>
            </svg>
            <div className="heroTop"><span className="pill ink">{t('rrFromSide')}</span></div>
          </section>
          <section className="card previewInfo">
            <div className="bigNum"><b className="mono">{i + 1}</b><span>/ {N} · {many ? `${t('rrFace')} ${step.x.face + 1}/${route.faces.length} · ` : ''}{t('rrRow')} {cur.row + 1}/{plan.rows} · ≈ {mmss(route.seconds)}</span></div>
            {route.parts.length > 1 && <div className="kv"><span>{t('rrFile')}</span><b>{part + 1}/{route.parts.length} · ≈ {mmss(route.partSeconds[part] ?? 0)}</b></div>}
            <div className="kv"><span>{t('rrHeight')}</span><b>{cur.height.toFixed(1)} m{route.height - route.heightMin > 0.05 ? ` (${route.heightMin.toFixed(1)}–${route.height.toFixed(1)})` : ''}</b></div>
            <div className="kv"><span>{t('rrDistance')}</span><b>{s.distance.toFixed(1)} m · {t('rrNearest')} {plan.clearance.toFixed(1)} m</b></div>
            <div className="kv"><span>{t('rrHeading')}</span><b>{plan.heading.toFixed(0)}° {compass(plan.heading, th)} · gimbal {plan.gimbalPitch.toFixed(0)}°</b></div>
            {plan.tiles && <div className="kv"><span>{t('rrCourses')}</span><b>{plan.tiles.whole}/{plan.tiles.courses}{plan.tiles.whole === plan.tiles.courses ? ' ✓' : ''}</b></div>}
            {plan.lockTurn != null && <div className="kv"><span>{t('rrLock')}</span><b>{plan.lockTurn >= 0 ? '+' : ''}{plan.lockTurn.toFixed(1)}°</b></div>}
            {route.manualYaw && <div className="banner">{t('rrManualNote').replace('{s}', String(MANUAL_WAIT_S))}</div>}
            {Math.abs(s.trim) >= 0.05 && <div className="kv"><span>{t('rrTrim')}</span><b>{s.trim > 0 ? '+' : ''}{s.trim.toFixed(1)}°</b></div>}
            <div className="kv"><span>{t('rrAtPoint')}</span><b>{lens.key === 'ir' ? `IR + 24 mm · ${HOVER_S} s · ${(plan.mmPerPx / 10).toFixed(1)} cm/px` : `${lens.focal35} mm (${(lens.focal35 / 24).toFixed(lens.focal35 % 24 ? 1 : 0)}x) · ${HOVER_S} s · ${plan.mmPerPx.toFixed(2)} mm/px`}</b></div>
            {warns.map(([w, key]) => <div key={w} className="banner">{t(key)}</div>)}
            <div className="banner">{t('rrUntested')}</div>
            <div className="muted">{t('rrSameSpot')}</div>
          </section>
        </div>
      </div>
      <footer className="previewBar">
        <button className="rbtn" aria-label={t('rrPrev')} disabled={i === 0} onClick={() => { setPlay(false); setI(i - 1) }}><ChevronLeft size={20} /></button>
        <button className="rbtn" aria-label={play ? t('rrPause') : t('rrPlay')} onClick={() => { if (!play && i >= N - 1) setI(0); setPlay(!play) }}>{play ? <Pause size={18} /> : <Play size={18} />}</button>
        <button className="rbtn" aria-label={t('rrNext')} disabled={i >= N - 1} onClick={() => { setPlay(false); setI(i + 1) }}><ChevronRight size={20} /></button>
        <input className="range grow" type="range" min={0} max={N - 1} step={1} value={i} onChange={(e) => { setPlay(false); setI(Number(e.target.value)) }} aria-label={t('rrShots')} />
        {saved ? <span className="banner ok previewSaved">{t('exported')} {saved}</span> : error ? <span className="err">{error}</span> : null}
        <button className="btn primary" disabled={busy} onClick={onExport}><Download size={18} /> {t('exportRoute')}</button>
      </footer>
    </div>
  )
}
