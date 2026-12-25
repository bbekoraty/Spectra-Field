import { BatteryMedium, ChevronLeft, ChevronRight, Download, Eye, HelpCircle, ImagePlus, Pause, Play, Plus, X as Close } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useLang, useT, type Key } from '../../lib/i18n'
import { addRoute, fileName, saveToDevice } from '../../lib/library'
import { readPhotoMeta, type PhotoMeta } from '../../lib/photoMeta'
import { FACADE_DEFAULTS, NO_RTK_CLEARANCE, MAX_MARGIN, MAX_SPOTS, MIN_FLOOR, facadeKmz, planFacade, type FBlock, type FWarn, type FacadePlan, type FacadeSettings } from '../../lib/facadeRoute'
import { BATTERY_ALLOW, BATTERY_DEFAULT, BATTERY_MAX, BATTERY_MIN, HOVER_S, LENSES, MIN_CLEARANCE, MIN_TRAVEL_ABOVE } from '../../lib/roofRoute'
import { compass } from './SunTool'
import { Stepper } from './RoofRouteTool'
import { GuideSheet, GuideSteps } from './HelpGuide'

const BLOCK: Record<FBlock, Key> = { 'no-laser': 'frNoLaser', 'no-rel-alt': 'frNoRelAlt', 'no-position': 'frNoPosition', 'no-rtk': 'frNoRtk', 'same-spot': 'frSameSpot', sides: 'frSides', takeoff: 'frTakeoff', clearance: 'frTooClose', travel: 'rrTravelLow', empty: 'frEmpty' }
const WARN: Record<FWarn, Key> = { 'other-day': 'rrOtherDay', oblique: 'frOblique', uneven: 'frUneven', parts: 'frParts', 'not-wide': 'frNotWide', 'off-wall': 'frOffWall', 'no-rtk': 'frNoRtkWarn' }
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
type Aim = { url: string; name: string; meta: PhotoMeta }

/** The wall seen from the front, to scale: what is covered, every frame, the order, the lowest flying height. */
function Front({ plan, at }: { plan: FacadePlan; at?: number }) {
  const t = useT()
  const x0 = plan.left - 1, x1 = plan.right + 1, y0 = Math.min(0, plan.bottom) - 0.8, y1 = plan.top + 1
  const VW = 400, k = VW / (x1 - x0), VH = (y1 - y0) * k, px = 1 / k
  const X = (u: number) => (u - x0) * k, Y = (z: number) => (y1 - z) * k
  const cur = at == null ? null : plan.photos[at]!
  const floor = plan.heightMin
  return (
    <svg viewBox={`0 0 ${VW} ${VH}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label={t('frFront')}>
      <path d={`M0 ${Y(0)}H${VW}`} stroke="#fff" strokeOpacity={0.45} strokeWidth={1} />
      <text x={4} y={Y(0) + 11} fontSize={9} fill="#fff" fillOpacity={0.6}>{t('rrTakeoff')} 0 m</text>
      {plan.photos.some((p) => p.pitch < -0.5) && <>
        <path d={`M0 ${Y(floor)}H${VW}`} stroke="#ff6b60" strokeWidth={1} strokeDasharray="5 4" />
        <text x={VW - 4} y={Y(floor) - 3} textAnchor="end" fontSize={9} fill="#ff8a80" stroke="#1d1f1e" strokeWidth={3} paintOrder="stroke">{t('frFloor')} {floor.toFixed(1)} m</text>
      </>}
      <path d={`M${X(plan.left)} ${Y(plan.bottom)}L${plan.edge.map((p) => `${X(p.u).toFixed(1)} ${Y(p.z).toFixed(1)}`).join('L')}L${X(plan.right)} ${Y(plan.bottom)}Z`} fill="rgba(79,91,255,.14)" stroke="#8088ff" strokeWidth={1.2} strokeDasharray="6 4" />
      {plan.photos.map((p, n) => <rect key={n} x={X(p.u - p.half[0])} y={Y(p.z + p.half[1])} width={p.half[0] * 2 * k} height={p.half[1] * 2 * k}
        fill={at != null && n < at ? 'rgba(242,136,75,.22)' : 'rgba(255,255,255,.07)'} stroke="#fff" strokeOpacity={0.75} strokeWidth={0.7} />)}
      <path d={`M${plan.photos.map((p) => `${X(p.u).toFixed(1)} ${Y(p.z).toFixed(1)}`).join('L')}`} fill="none" stroke={at == null ? '#f2884b' : '#fff'} strokeOpacity={at == null ? 1 : 0.5} strokeWidth={1.3} strokeLinejoin="round" />
      {at != null && at > 0 && <path d={`M${plan.photos.slice(0, at + 1).map((p) => `${X(p.u).toFixed(1)} ${Y(p.z).toFixed(1)}`).join('L')}`} fill="none" stroke="#f2884b" strokeWidth={1.8} strokeLinejoin="round" />}
      {plan.spots.map((sp, n) => <g key={n}>
        <circle cx={X(sp.u)} cy={Y(sp.z)} r={8} fill="#4f5bff" stroke="#fff" strokeWidth={1.5} />
        <text x={X(sp.u)} y={Y(sp.z) + 3.2} textAnchor="middle" fontSize={9} fontWeight={600} fill="#fff">{sp.n + 1}</text>
      </g>)}
      {cur ? <>
        <rect x={X(cur.u - cur.half[0])} y={Y(cur.z + cur.half[1])} width={cur.half[0] * 2 * k} height={cur.half[1] * 2 * k} fill="rgba(242,136,75,.3)" stroke="#f2884b" strokeWidth={2} />
        {Math.abs(plan.shots[cur.point]!.height - cur.z) > 0.05 && <path d={`M${X(cur.u)} ${Y(plan.shots[cur.point]!.height)}L${X(cur.u)} ${Y(cur.z)}`} stroke="#f2884b" strokeWidth={1.2} strokeDasharray="3 3" />}
        <circle cx={X(cur.u)} cy={Y(plan.shots[cur.point]!.height)} r={6.5} fill="#171918" stroke="#fff" strokeWidth={1.5} />
      </> : plan.photos.length > 0 && [0, plan.photos.length - 1].map((n) => { const p = plan.photos[n]!; return <g key={n}>
        <circle cx={X(p.u)} cy={Y(p.z)} r={7} fill={n === 0 ? '#171918' : '#f2884b'} stroke="#fff" strokeWidth={1.2} />
        <text x={X(p.u)} y={Y(p.z) + 3} textAnchor="middle" fontSize={8} fontWeight={600} fill="#fff">{n + 1}</text>
      </g> })}
      <text x={X((plan.left + plan.right) / 2)} y={Y(plan.top) - 5 * Math.min(1, px * 40)} textAnchor="middle" fontSize={10} fill="#fff" fillOpacity={0.85}>{(plan.right - plan.left).toFixed(1)} × {(plan.top - plan.bottom).toFixed(1)} m</text>
    </svg>
  )
}

/** The wall seen from its end: the distance, the heights flown and where each photo looks. */
function Side({ plan, s, at }: { plan: FacadePlan; s: FacadeSettings; at: number }) {
  const t = useT()
  const cur = plan.photos[at]!, here = plan.shots[cur.point]!
  const lanes = [...new Set(plan.shots.map((x) => x.height))]
  const SW = 340, SH = 220, PADL = 14, PADR = 112
  const x1 = s.distance + 2, y0 = Math.min(0, plan.bottom) - 0.8, y1 = plan.travel + 1.5
  const sc = Math.min((SW - PADL - PADR) / (x1 + 1), (SH - 16) / (y1 - y0))
  const X = (d: number) => PADL + (d + 1) * sc, Y = (h: number) => SH - 8 - (h - y0) * sc
  const label = (h: number, text: string, strong = false) => <text x={SW - PADR + 8} y={Y(h) + 3.5} fontSize={12} fill={strong ? '#171918' : '#5d615f'} fontWeight={strong ? 600 : 400}>{text}</text>
  return (
    <svg viewBox={`0 0 ${SW} ${SH}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label={t('rrFromSide')}>
      <path d={`M${PADL} ${Y(0)}H${SW - PADR}`} stroke="#171918" strokeOpacity={0.35} strokeWidth={1} />
      <path d={`M${PADL} ${Y(plan.travel)}H${SW - PADR}`} stroke="#4f5bff" strokeWidth={1} strokeDasharray="5 4" />
      {s.proud > 0 && <rect x={X(0)} y={Y(plan.top)} width={s.proud * sc} height={(plan.top - Math.min(0, plan.bottom)) * sc} fill="#e5484d" fillOpacity={0.14} />}
      <path d={`M${X(0)} ${Y(plan.top)}V${Y(Math.min(0, plan.bottom))}`} stroke="#171918" strokeWidth={3.5} strokeLinecap="round" />
      <path d={`M${X(0)} ${Y(plan.top)}V${Y(plan.bottom)}`} stroke="#4f5bff" strokeWidth={3.5} strokeLinecap="round" strokeOpacity={0.55} />
      {lanes.map((h) => <circle key={h} cx={X(s.distance)} cy={Y(h)} r={h === here.height ? 0 : 3.5} fill="#5d615f" opacity={0.5} />)}
      <path d={`M${X(s.distance)} ${Y(here.height)}L${X(0)} ${Y(cur.z)}`} stroke="#f2884b" strokeWidth={1.6} />
      <path d={`M${X(0)} ${Y(cur.z + cur.half[1])}V${Y(cur.z - cur.half[1])}`} stroke="#f2884b" strokeWidth={5} strokeLinecap="round" />
      <circle cx={X(s.distance)} cy={Y(here.height)} r={6} fill="#f2884b" stroke="#fff" strokeWidth={1.5} />
      {label(plan.travel, `${t('rrTravel')} ${plan.travel.toFixed(0)} m`)}
      {Math.abs(Y(here.height) - Y(plan.travel)) > 15 && Math.abs(Y(here.height) - Y(0)) > 15 && label(here.height, `${here.height.toFixed(1)} m`, true)}
      {label(0, `${t('rrTakeoff')} 0 m`)}
      <text x={(X(0) + X(s.distance)) / 2} y={Y(0) + 12} textAnchor="middle" fontSize={11} fill="#5d615f">{s.distance.toFixed(1)} m</text>
    </svg>
  )
}

function Preview({ plan, s, warns, busy, saved, error, onExport, onClose }: { plan: FacadePlan; s: FacadeSettings; warns: string[]; busy: boolean; saved: string | null; error: string | null; onExport(): void; onClose(): void }) {
  const t = useT()
  const th = useLang() === 'th'
  const [i, setI] = useState(0)
  const [play, setPlay] = useState(false)
  const N = plan.photos.length
  useEffect(() => {
    if (!play) return
    const id = setInterval(() => setI((x) => { if (x >= N - 1) { setPlay(false); return x } return x + 1 }), 450)
    return () => clearInterval(id)
  }, [play, N])
  const cur = plan.photos[Math.min(i, N - 1)]!, here = plan.shots[cur.point]!
  const lens = LENSES.find((l) => l.key === s.lens)!
  return (
    <div className="preview" role="dialog" aria-label={t('rrPreview')}>
      <header className="previewTop">
        <h2 className="grow">{t('rrPreview')}</h2>
        <button className="rbtn" aria-label={t('back')} onClick={onClose}><Close size={20} /></button>
      </header>
      <div className="previewBody">
        <section className="stage photoStage previewPhoto wallStage">
          <Front plan={plan} at={i} />
          <div className="heroTop"><span className="pill ink">{t('frFront')}</span></div>
        </section>
        <div className="previewSide">
          <section className="stage sideStage">
            <Side plan={plan} s={s} at={i} />
            <div className="heroTop"><span className="pill ink">{t('rrFromSide')}</span></div>
          </section>
          <section className="card previewInfo">
            <div className="bigNum"><b className="mono">{i + 1}</b><span>/ {N} · {t('frPoints')} {cur.point + 1}/{plan.shots.length} · ≈ {mmss(plan.seconds)}</span></div>
            <div className="kv"><span>{t('rrHeight')}</span><b>{here.height.toFixed(1)} m ({plan.heightMin.toFixed(1)}–{plan.height.toFixed(1)})</b></div>
            <div className="kv"><span>{t('frDistance')}</span><b>{s.distance.toFixed(1)} m · {t('frClearance')} {plan.clearance.toFixed(1)} m</b></div>
            <div className="kv"><span>{t('rrHeading')}</span><b>{plan.heading.toFixed(0)}° {compass(plan.heading, th)} · gimbal {Math.round(cur.pitch) || 0}°</b></div>
            <div className="kv"><span>{t('rrAtPoint')}</span><b>{lens.focal35} mm ({(lens.focal35 / 24).toFixed(lens.focal35 % 24 ? 1 : 0)}x) · {HOVER_S} s · {plan.mmPerPx.toFixed(2)} mm/px</b></div>
            {warns.map((w) => <div key={w} className="banner">{w}</div>)}
            <div className="banner">{t('frUntested')}</div>
            <div className="muted">{t('frSameTakeoff')}</div>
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

/**
 * Close-up route over one wall: pick the two photos aimed at the wall's top corners, set the distance, the margin
 * and how far down to cover, check every frame on the front view, export the route for DJI Pilot 2. The limits (5 m
 * from the wall, RTK fix, lowest flying height, travel height) are fixed in lib/facadeRoute.ts.
 */
export function FacadeRouteTool() {
  const t = useT()
  const th = useLang() === 'th'
  const [aims, setAims] = useState<Array<Aim | null>>([null, null])
  const [s, setS] = useState<FacadeSettings>(FACADE_DEFAULTS)
  const [name, setName] = useState('')
  const [help, setHelp] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [preview, setPreview] = useState(false)
  const set = (p: Partial<FacadeSettings>) => { setSaved(null); setS((x) => ({ ...x, ...p })) }
  const plan = useMemo(() => planFacade(aims.map((a) => a?.meta ?? null), s), [aims, s])
  const got = aims.filter(Boolean).length, both = got >= 2
  const noFix = aims.some((a) => a && a.meta.rtkFlag !== 50)
  const ready = both && !plan.blocks.length && plan.shots.length > 0
  const warnText = plan.warns.map((w) => t(WARN[w]).replace('{n}', String(plan.parts.length)))

  const pick = async (slot: number, file: File) => {
    setError(null); setSaved(null)
    try {
      const meta = await readPhotoMeta(file)
      setAims((a) => { const next = [...a]; if (next[slot]) URL.revokeObjectURL(next[slot]!.url); next[slot] = { url: URL.createObjectURL(file), name: file.name, meta }; return next })
      set({ travel: null })
    } catch { setError(t('cantRead')) }
  }
  const drop = (slot: number) => {
    setSaved(null)
    setAims((a) => { if (a[slot]) URL.revokeObjectURL(a[slot]!.url); const next = a.filter((_, i) => i !== slot); while (next.length < 2) next.push(null); return next })
    set({ travel: null })
  }
  const send = async () => {
    if (!ready) return
    setBusy(true); setError(null)
    try {
      const title = name.trim() || 'Wall route', files = facadeKmz(plan, s)
      let last = ''
      for (let k = 0; k < files.length; k++) {
        const part = files.length > 1 ? `${title} ${k + 1}of${files.length}` : title
        const file = new File([files[k] as BlobPart], fileName(part, 'kmz'), { type: 'application/vnd.google-earth.kmz' })
        await addRoute(file, part)
        last = await saveToDevice(file.name, file)
      }
      setSaved(files.length > 1 ? `${last} (${files.length})` : last)
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }

  // the two top corners, then one more slot at a time for an apex or any other turn of the top edge
  const shown = aims.every(Boolean) && aims.length < MAX_SPOTS ? [...aims, null] : aims
  const slots = (
    <div className="aimRow">
      {shown.map((aim, n) => (
        <div key={n} className="thumb">
          <label className="aim">
            {aim ? <><img src={aim.url} alt={aim.name} /><span className="cross" /></> : n < 2 ? <ImagePlus size={24} /> : <><Plus size={22} /><span>{t('frMore')}</span></>}
            {(aim || n < 2) && <span className="pill ink">{n < 2 ? `${t('frCorner')} ${n + 1}` : n + 1}</span>}
            <input type="file" accept="image/jpeg" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void pick(n, f); e.target.value = '' }} />
          </label>
          {aim && <button aria-label={`${t('clear')} ${n + 1}`} onClick={() => drop(n)}><Close size={14} /></button>}
        </div>
      ))}
    </div>
  )
  const helpCard = help && <GuideSheet which="wall" onClose={() => setHelp(false)} />
  if (!both) {
    return <>
      <div className="banner">{t('frUntested')}</div>
      <section className="card">
        <div className="row"><span className="grow muted">{t('frPick')}</span>
          <button className="help" aria-label={t('rrHow')} aria-expanded={help} onClick={() => setHelp(!help)}><HelpCircle size={18} /></button></div>
        {slots}
        {error && <div className="err">{error}</div>}
      </section>
      <GuideSteps which="wall" />
      {helpCard}
    </>
  }
  return (
    <div className="cols wideLeft">
      <div className="pane stick">
        <section className="stage hero photoStage wallStage">
          {plan.width > 0 && <Front plan={plan} />}
          <div className="heroTop"><span className="pill ink">{plan.shots.length ? `${plan.photos.length} ${t('rrShots')}` : t('frFront')}</span></div>
        </section>
      </div>
      <div className="pane">
        <div className="banner">{t('frUntested')}</div>
        {plan.blocks.map((b) => <div key={b} className="banner err">{t(BLOCK[b])}</div>)}
        {warnText.map((w) => <div key={w} className="banner">{w}</div>)}
        {error && <div className="banner err">{error}</div>}
        <section className="card">
          <div className="row"><span className="grow t">{t('frPick')}</span>
            <button className="help" aria-label={t('rrHow')} aria-expanded={help} onClick={() => setHelp(!help)}><HelpCircle size={18} /></button></div>
          {slots}
          <div className="kv"><span>{t('frWidth')}</span><b>{plan.width ? `${plan.width.toFixed(2)} m` : '—'}</b></div>
          <div className="kv"><span>{t('frTop')}</span><b>{plan.spots.length ? `${plan.spots.map((p) => p.z.toFixed(1)).join(' · ')} m` : '—'}</b></div>
          <div className="kv"><span>RTK fix</span><b>{aims.filter(Boolean).map((a) => (a!.meta.rtkFlag === 50 ? '✓' : '✗')).join(' ')}</b></div>
          {noFix && <div className="row">
            <span className="muted grow">{t('frNoRtkAllow')}</span>
            <div className="seg small" role="group" aria-label={t('frNoRtkAllow')}>
              <button aria-pressed={!s.noRtk} onClick={() => set({ noRtk: false })}>{t('rrOff')}</button>
              <button aria-pressed={!!s.noRtk} onClick={() => set({ noRtk: true, distance: Math.max(s.distance, NO_RTK_CLEARANCE + s.proud) })}>{t('rrOn')}</button>
            </div>
          </div>}
        </section>
        {helpCard}
        <section className="card">
          <div className="seg">
            <button aria-pressed={s.lens === 'tele'} onClick={() => set({ lens: 'tele' })}>168 mm · 7x</button>
            <button aria-pressed={s.lens === 'mid'} onClick={() => set({ lens: 'mid' })}>70 mm · 2.9x</button>
          </div>
          <div className="row"><span className="muted grow">{t('frDistance')}</span><span className="pill mono">{s.distance.toFixed(1)} m</span></div>
          <input className="range" type="range" min={noFix && s.noRtk ? NO_RTK_CLEARANCE : MIN_CLEARANCE} max={40} step={0.5} value={s.distance} onChange={(e) => set({ distance: Number(e.target.value) })} aria-label={t('frDistance')} />
          <Stepper label={t('frProud')} value={s.proud} unit="m" step={0.1} min={0} max={5} digits={1} onChange={(v) => set({ proud: Math.round(v * 10) / 10 })} />
          <Stepper label={t('frMargin')} value={s.margin} unit="m" step={0.1} min={0} max={MAX_MARGIN} digits={1} onChange={(v) => set({ margin: Math.round(v * 10) / 10, travel: null })} />
          <Stepper label={t('frBottom')} value={s.bottom} unit="m" step={0.5} min={-5} max={Math.max(-5, Math.floor((plan.top - 0.5) * 2) / 2)} digits={1} onChange={(v) => set({ bottom: v })} />
          <Stepper label={t('frFloor')} value={s.floor} unit="m" step={0.5} min={MIN_FLOOR} max={20} digits={1} onChange={(v) => set({ floor: v, travel: null })} />
          {plan.shots.length > 0 && <Stepper label={t('rrTravel')} value={plan.travel} unit="m" step={1} min={Math.ceil(plan.height + MIN_TRAVEL_ABOVE)} max={120} onChange={(v) => set({ travel: v })} />}
          <div className="row">
            <span className="muted grow"><BatteryMedium size={16} style={{ verticalAlign: '-3px' }} /> {t('rrBattery')}</span>
            <div className="seg small" role="group" aria-label={t('rrBattery')}>
              <button aria-pressed={s.battery == null} onClick={() => set({ battery: null })}>{t('rrOff')}</button>
              <button aria-pressed={s.battery != null} onClick={() => { if (s.battery == null) set({ battery: BATTERY_DEFAULT }) }}>{t('rrOn')}</button>
            </div>
          </div>
          {s.battery != null && <>
            <Stepper label={t('rrBatteryMin')} value={s.battery} unit="min" step={1} min={BATTERY_MIN} max={BATTERY_MAX} onChange={(v) => set({ battery: v })} />
            <div className="muted">{t('rrBatteryNote').replace('{m}', String(BATTERY_ALLOW / 60))}</div>
          </>}
        </section>
        {plan.shots.length > 0 && (
          <section className="card">
            <div className="bigNum"><b className="spec">{plan.photos.length}</b><span>{t('rrShots')} · {plan.rows} × {plan.cols} · ≈ {mmss(plan.seconds)}</span></div>
            {plan.parts.length > 1 && <div className="kv"><span>{t('rrFiles')}</span><b>{plan.parts.length} · {plan.partSeconds.map(mmss).join(' / ')}</b></div>}
            <div className="kv"><span>{t('frCovered')}</span><b>{(plan.right - plan.left).toFixed(1)} × {(plan.top - plan.bottom).toFixed(1)} m</b></div>
            <div className="kv"><span>{t('frameSize')}</span><b>{plan.frame[0].toFixed(1)} × {plan.frame[1].toFixed(1)} m · {plan.mmPerPx.toFixed(2)} mm/px</b></div>
            <div className="kv"><span>{t('frClearance')}</span><b>{plan.clearance.toFixed(1)} m</b></div>
            <div className="kv"><span>{t('rrHeight')}</span><b>{plan.heightMin.toFixed(1)}–{plan.height.toFixed(1)} m · {t('rrTravel')} {plan.travel.toFixed(0)} m</b></div>
            <div className="kv"><span>{t('rrHeading')}</span><b>{plan.heading.toFixed(0)}° {compass(plan.heading, th)} · {plan.shots.length} {t('frPoints')}</b></div>
          </section>
        )}
        <section className="card">
          <label className="field"><span>{t('name')}</span><input className="input" maxLength={80} enterKeyHint="done" value={name} onChange={(e) => { setSaved(null); setName(e.target.value) }} /></label>
          {saved && <div className="banner ok">{t('exported')} {saved}</div>}
          <button className="btn primary block" disabled={!ready || !name.trim()} onClick={() => { setError(null); setPreview(true) }}><Eye size={18} /> {t('rrPreview')}</button>
        </section>
      </div>
      {preview && ready && <Preview plan={plan} s={s} warns={warnText} busy={busy} saved={saved} error={error} onExport={() => void send()} onClose={() => setPreview(false)} />}
    </div>
  )
}
