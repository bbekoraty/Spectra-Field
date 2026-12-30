import { BatteryMedium, Compass, Eye, HelpCircle, ImagePlus, Maximize, Minus, ArrowUp, Plus, RotateCcw, Ruler, ScanLine, Trash2, Undo2, ZoomIn, ZoomOut } from 'lucide-react'
import { GuideSheet, GuideSteps } from './HelpGuide'
import { GLARE_DEG, SOLAR_DEFAULTS, glareAngle, irGsdCm, irMaxDistance, laserSpots, slopeFrom, type Slope } from '../../lib/solarRoute'
import { sunAt } from '../../lib/sun'
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { useLang, useT, type Key } from '../../lib/i18n'
import { addRoute, fileName, saveToDevice } from '../../lib/library'
import { readPhotoMeta, type PhotoMeta } from '../../lib/photoMeta'
import { BATTERY_ALLOW, BATTERY_DEFAULT, BATTERY_MAX, BATTERY_MIN, DEFAULTS, IR_GSD_MAX_CM, IR_MAX_TILT, MANUAL_WAIT_S, MAX_FACES, MAX_PITCH, MAX_TRIM, MIN_CLEARANCE, MIN_TRAVEL_ABOVE, cameraOf, photoHeading, planRoofs, roofLevel, roofRouteKmz, toPhoto, type Block, type Px, type Settings, type Warn } from '../../lib/roofRoute'
import { combine, photoAngle } from '../../lib/tileAngle'
import { fmtDate } from '../../lib/geo'
import { compass } from './SunTool'
import { RoofPreview } from './RoofPreview'

const CORNER: Key[] = ['rrEaveL', 'rrEaveR', 'rrRidgeR', 'rrRidgeL']
const BLOCK: Record<Block, Key> = { 'no-laser': 'rrNoLaser', 'no-rel-alt': 'rrNoRelAlt', 'no-position': 'rrNoPosition', 'no-camera': 'rrNoCamera', corners: 'rrBadCorners', order: 'rrBadOrder', clearance: 'rrTooClose', travel: 'rrTravelLow', empty: 'rrBadCorners', 'tile-close': 'rrTileClose', gsd: 'soGsd', small: 'soSmall' }
const WARN: Record<Warn, Key> = { 'no-rtk': 'rrNoRtk', tilted: 'rrTilted', 'other-day': 'rrOtherDay', many: 'rrMany', 'not-wide': 'rrNotWide', 'pitch-doubt': 'rrPitchDoubt', 'lock-far': 'rrLockFar', skew: 'hdSkew' }
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/** A number changed by − / + only, so the remote's keyboard is never needed. */
export function Stepper({ label, value, unit, step, min, max, digits, onChange }: { label: string; value: number; unit: string; step: number; min: number; max: number; digits?: number; onChange(v: number): void }) {
  const set = (v: number) => onChange(Math.min(max, Math.max(min, Math.round(v / step) * step)))
  return (
    <div className="row stepper">
      <span className="muted grow">{label}</span>
      <button className="rbtn" aria-label={`${label} −`} disabled={value <= min} onClick={() => set(value - step)}><Minus size={18} /></button>
      <span className="pill mono">{value.toFixed(digits ?? (step < 1 ? 1 : 0))} {unit}</span>
      <button className="rbtn" aria-label={`${label} +`} disabled={value >= max} onClick={() => set(value + step)}><Plus size={18} /></button>
    </div>
  )
}

/**
 * Close-up route over one roof face: pick the overview photo taken straight down, tap the face's four corners, check
 * every frame drawn on the photo, export the route for DJI Pilot 2. The limits (5 m from the roof, travel height
 * 2 m above the route, no export without the laser) are fixed in lib/roofRoute.ts.
 */
/** the pitch measured from photos aimed at the surface with the laser (lib/solarRoute.ts): a button and its result */
export function SlopeButton({ onPitch }: { onPitch(pitch: number): void }) {
  const t = useT()
  const [got, setGot] = useState<Slope | 'busy' | 'error' | 'few' | null>(null)
  const read = async (files: FileList) => {
    setGot('busy')
    try {
      const { spots, error } = laserSpots(await Promise.all(Array.from(files).slice(0, 6).map((f) => readPhotoMeta(f))))
      const sl = error ? null : slopeFrom(spots)
      if (!sl) { setGot(error || spots.length >= 2 ? 'error' : 'few'); return }
      setGot(sl); onPitch(Math.round(sl.pitch))
    } catch { setGot('error') }
  }
  return <>
    <label className="btn sm block"><Ruler size={17} /> {t('slMeasure')}
      <input type="file" accept="image/jpeg" multiple hidden onChange={(e) => { if (e.target.files?.length) void read(e.target.files); e.target.value = '' }} /></label>
    {got === 'busy' && <div className="muted">{t('reading')}</div>}
    {got === 'few' && <div className="err">{t('slFew')}</div>}
    {got === 'error' && <div className="err">{t('slBad')}</div>}
    {got && typeof got === 'object' && <div className="banner ok">{t('slGot')} {got.pitch.toFixed(1)}° ± {got.err.toFixed(1)}° · {got.run.toFixed(1)} m</div>}
  </>
}

export function RoofRouteTool({ solar: thermalFirst = false }: { solar?: boolean }) {
  // the thermal camera can be chosen in either tool; the photo and the corners stay when it is
  const [solar, setSolar] = useState(thermalFirst)
  const START: Settings = solar ? { ...DEFAULTS, ...SOLAR_DEFAULTS } : DEFAULTS
  const maxDistance = solar ? irMaxDistance(IR_GSD_MAX_CM) : 40
  const maxTilt = solar ? IR_MAX_TILT : 45
  const t = useT()
  const th = useLang() === 'th'
  const [photo, setPhoto] = useState<{ url: string; name: string; meta: PhotoMeta } | null>(null)
  const [error, setError] = useState<string | null>(null)
  // the roof's faces, each four corners on the overview photo; the one being marked is `active`
  const [faces, setFaces] = useState<Px[][]>([[]])
  const [active, setActive] = useState(0)
  const corners = faces[active] ?? []
  const setCorners = (next: Px[] | ((c: Px[]) => Px[])) => setFaces((fs) => fs.map((c, i) => (i === active ? (typeof next === 'function' ? next(c) : next) : c)))
  const [s, setS] = useState<Settings>(START)
  const [name, setName] = useState('')
  const [help, setHelp] = useState(false)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState<string | null>(null)
  const [preview, setPreview] = useState(false)
  const [ref, setRef] = useState<{ yaw: number; angle: number; name: string } | 'busy' | 'error' | null>(null)
  const [measured, setMeasured] = useState<{ angle: number; spread: number; n: number; weak: boolean } | 'busy' | 'error' | null>(null)
  // the part of the photo on screen (zoomed in), in photo pixels; null = the whole photo
  const [vb, setVb] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const [dragAt, setDragAt] = useState<Px | null>(null)
  const svg = useRef<SVGSVGElement>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<{ mode: 'tap' | 'pan' | 'corner' | 'pinch'; idx?: number; x0: number; y0: number; vb0: { x: number; y: number; w: number; h: number }; d0?: number } | null>(null)
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url) }, [photo])

  const pick = async (file: File) => {
    setError(null); setSaved(null)
    try {
      const meta = await readPhotoMeta(file)
      if (!meta.width || !meta.height) throw new Error('size')
      setPhoto({ url: URL.createObjectURL(file), name: file.name, meta })
      setFaces([[]]); setActive(0); setS(START); setVb(null); setMeasured(null); setRef(null)
      setName(`${solar ? 'Solar' : 'Roof'} ${file.name.replace(/\.[^.]+$/, '').replace(/^DJI_/, '').slice(0, 14)}`)
    } catch { setError(t('rrNotDji')) }
  }

  const meta = photo?.meta
  const cam = useMemo(() => (meta ? cameraOf(meta) : null), [meta])
  const route = useMemo(() => (meta ? planRoofs(meta, faces, s) : null), [meta, faces, s])
  const plan = route?.faces[active] ?? null
  const many = faces.length > 1
  const level = meta ? roofLevel(meta) : null
  const head = meta ? photoHeading(meta) : null
  const W = meta?.width ?? 4, H = meta?.height ?? 3
  const view = vb ?? { x: 0, y: 0, w: W, h: H }
  const k = view.w / 400      // k: one "screen" unit on the photo, at the zoom shown
  const ready = Boolean(route && faces.every((c) => c.length === 4) && !route.blocks.length && route.photos)
  const addFace = () => { setSaved(null); setFaces((fs) => [...fs, []]); setActive(faces.length) }
  const removeFace = () => { setSaved(null); setFaces((fs) => (fs.length > 1 ? fs.filter((_, i) => i !== active) : [[]])); setActive(Math.max(0, active - 1)) }
  const set = (p: Partial<Settings>) => { setSaved(null); setS((x) => ({ ...x, ...p })) }

  // ---- zoom and pan on the photo: one finger marks or drags a corner (or pans when zoomed in), two fingers zoom ----
  type Box = { x: number; y: number; w: number; h: number }
  const MIN_W = W / 12
  const fit = (b: Box): Box | null => {
    const w = Math.min(W, Math.max(MIN_W, b.w)), h = (w * H) / W
    if (w >= W - 1e-6) return null
    return { w, h, x: Math.min(W - w, Math.max(0, b.x)), y: Math.min(H - h, Math.max(0, b.y)) }
  }
  /** where a screen point falls on the photo, for the box shown (the photo is fitted inside the element) */
  const place = (b: Box) => {
    const r = svg.current!.getBoundingClientRect()
    const sc = Math.min(r.width / b.w, r.height / b.h)
    return { sc, ox: r.left + (r.width - b.w * sc) / 2, oy: r.top + (r.height - b.h * sc) / 2 }
  }
  const toPx = (cx: number, cy: number, b: Box = view): Px => {
    const { sc, ox, oy } = place(b)
    return [Math.min(W, Math.max(0, b.x + (cx - ox) / sc)), Math.min(H, Math.max(0, b.y + (cy - oy) / sc))]
  }
  /** zoom by `f` keeping the photo point under (cx, cy) where it is */
  const zoomAt = (f: number, cx: number, cy: number, b0: Box = view) => {
    if (!svg.current) return
    const [px, py] = toPx(cx, cy, b0)
    const w = Math.min(W, Math.max(MIN_W, b0.w / f)), h = (w * H) / W
    const { sc, ox, oy } = place({ x: 0, y: 0, w, h })
    setVb(fit({ w, h, x: px - (cx - ox) / sc, y: py - (cy - oy) / sc }))
  }
  const zoomCentre = (f: number) => {
    const r = svg.current?.getBoundingClientRect()
    if (r) zoomAt(f, r.left + r.width / 2, r.top + r.height / 2)
  }
  const down = (e: RPointerEvent<SVGSVGElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const ps = [...pointers.current.values()]
    if (ps.length === 2) {
      setDragAt(null)
      gesture.current = { mode: 'pinch', x0: (ps[0]!.x + ps[1]!.x) / 2, y0: (ps[0]!.y + ps[1]!.y) / 2, vb0: view, d0: Math.hypot(ps[0]!.x - ps[1]!.x, ps[0]!.y - ps[1]!.y) }
      return
    }
    if (ps.length > 2) return
    const p = toPx(e.clientX, e.clientY)
    const near = corners.findIndex((c) => Math.hypot(c[0] - p[0], c[1] - p[1]) < 24 * k)
    gesture.current = near >= 0 ? { mode: 'corner', idx: near, x0: e.clientX, y0: e.clientY, vb0: view } : { mode: 'tap', x0: e.clientX, y0: e.clientY, vb0: view }
    if (near >= 0) setDragAt(corners[near]!)
  }
  const move = (e: RPointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const g = gesture.current
    if (!g) return
    if (g.mode === 'pinch') {
      const ps = [...pointers.current.values()]
      if (ps.length < 2) return
      const d = Math.hypot(ps[0]!.x - ps[1]!.x, ps[0]!.y - ps[1]!.y), cx = (ps[0]!.x + ps[1]!.x) / 2, cy = (ps[0]!.y + ps[1]!.y) / 2
      // the photo point under the fingers' first centre follows the centre
      const [px, py] = toPx(g.x0, g.y0, g.vb0)
      const w = Math.min(W, Math.max(MIN_W, (g.vb0.w * g.d0!) / Math.max(d, 1))), h = (w * H) / W
      const { sc, ox, oy } = place({ x: 0, y: 0, w, h })
      setVb(fit({ w, h, x: px - (cx - ox) / sc, y: py - (cy - oy) / sc }))
      return
    }
    if (g.mode === 'corner') {
      const p = toPx(e.clientX, e.clientY)
      setSaved(null); setDragAt(p)
      setCorners((c) => c.map((x, i) => (i === g.idx ? p : x)))
      return
    }
    const moved = Math.hypot(e.clientX - g.x0, e.clientY - g.y0) > 8
    if (g.mode === 'tap' && moved && vb) g.mode = 'pan'
    if (g.mode === 'pan') {
      const { sc } = place(g.vb0)
      setVb(fit({ ...g.vb0, x: g.vb0.x - (e.clientX - g.x0) / sc, y: g.vb0.y - (e.clientY - g.y0) / sc }))
    }
  }
  const up = (e: RPointerEvent) => {
    const g = gesture.current
    pointers.current.delete(e.pointerId)
    if (g?.mode === 'tap' && pointers.current.size === 0 && corners.length < 4 && Math.hypot(e.clientX - g.x0, e.clientY - g.y0) <= 8) {
      setSaved(null); setCorners([...corners, toPx(e.clientX, e.clientY)])
    }
    if (pointers.current.size === 0) { gesture.current = null; setDragAt(null) }
    else if (g?.mode === 'pinch') gesture.current = null
  }
  const wheel = (e: React.WheelEvent) => { zoomAt(e.deltaY < 0 ? 1.25 : 0.8, e.clientX, e.clientY) }

  /**
   * One reference close-up taken over this roof: the direction its camera faced (from the file) plus how far the tile
   * joints are turned in it is the true direction of the tile lines; the route's heading is locked to it.
   */
  const lockFrom = async (file: File) => {
    setRef('busy')
    try {
      const [m, a] = await Promise.all([readPhotoMeta(file), photoAngle(file)])
      const yaw = photoHeading(m)
      if (yaw == null || a.strength < 0.15) { setRef('error'); return }
      setRef({ yaw, angle: a.angle, name: file.name })
      set({ lock: yaw + a.angle, trim: 0 })
    } catch { setRef('error') }
  }

  /** close-up photos from a flight of this route: how far their tile joints are turned → the trim to add */
  const measure = async (files: FileList) => {
    setMeasured('busy')
    try {
      const r = await Promise.all(Array.from(files).slice(0, 20).map((f) => photoAngle(f)))
      const c = combine(r.map((x) => x.angle))
      setMeasured({ ...c, n: r.length, weak: r.some((x) => x.strength < 0.15) || c.spread > 1.5 })
    } catch { setMeasured('error') }
  }

  const send = async () => {
    if (!route || !meta || !ready) return
    setBusy(true); setError(null)
    try {
      const title = name.trim() || (solar ? 'Solar route' : 'Roof route'), files = roofRouteKmz(route, s, meta)
      let last = ''
      for (let n = 0; n < files.length; n++) {
        const part = files.length > 1 ? `${title} ${n + 1}of${files.length}` : title
        const file = new File([files[n] as BlobPart], fileName(part, 'kmz'), { type: 'application/vnd.google-earth.kmz' })
        await addRoute(file, part)
        last = await saveToDevice(file.name, file)
      }
      setSaved(files.length > 1 ? `${last} (${files.length})` : last)
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }

  const input = <input type="file" accept="image/jpeg" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void pick(f); e.target.value = '' }} />
  const guide = solar ? 'solar' : 'roof'
  const helpCard = help && <GuideSheet which={guide} onClose={() => setHelp(false)} />
  // the sun mirrored in the modules, now, at the place of the photo
  const glare = solar && plan && meta?.lat != null && meta.lon != null && plan.shots.length
    ? (() => { const sun = sunAt(new Date(), meta.lat!, meta.lon!); return glareAngle(plan.up, s.pitch ?? 0, s.fix != null ? 0 : Math.min(maxTilt, s.tilt), sun.azimuth, sun.elevation) })() : null
  if (!photo || !meta) {
    return <>
      <div className="banner">{t('rrUntested')}</div>
      <div className="empty">
        <ImagePlus size={28} />{t('rrPick')}
        {error && <div className="err">{error}</div>}
        <div className="row">
          <label className="btn primary"><ImagePlus size={18} /> {t('rrChoose')}{input}</label>
          <button className="help" aria-label={t('rrHow')} aria-expanded={help} onClick={() => setHelp(!help)}><HelpCircle size={18} /></button>
        </div>
      </div>
      <GuideSteps which={guide} />
      {helpCard}
    </>
  }
  return (
    <div className="cols wideLeft">
      <div className="pane stick">
        <section className="stage hero photoStage">
          <svg ref={svg} viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} preserveAspectRatio="xMidYMid meet" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onWheel={wheel} role="img" aria-label={photo.name}>
            <image href={photo.url} width={W} height={H} />
            {cam && route && faces.map((c, fi) => fi === active || c.length < 2 ? null : (
              <g key={`f${fi}`} pointerEvents="none" opacity={0.6}>
                {route.faces[fi]!.shots.map((x, n) => <path key={n} d={`M${x.frame.map((q) => toPhoto(cam, q).map((v) => v.toFixed(0)).join(' ')).join('L')}Z`} fill="rgba(255,255,255,.08)" stroke="#fff" strokeWidth={0.8 * k} />)}
                <path d={`M${c.map((q) => q.join(' ')).join('L')}${c.length === 4 ? 'Z' : ''}`} fill="none" stroke="#8088ff" strokeWidth={2 * k} strokeDasharray={`${6 * k} ${4 * k}`} />
                {(() => { const [px, py] = [c.reduce((a, q) => a + q[0], 0) / c.length, c.reduce((a, q) => a + q[1], 0) / c.length]; return <g><circle cx={px} cy={py} r={14 * k} fill="#171918" stroke="#fff" strokeWidth={1.6 * k} /><text x={px} y={py + 4.5 * k} textAnchor="middle" fontSize={12 * k} fontWeight={600} fill="#fff">{fi + 1}</text></g> })()}
              </g>
            ))}
            {cam && plan && plan.courses.map((c, i) => { const a = toPhoto(cam, c[0]), b = toPhoto(cam, c[1]); return <path key={`c${i}`} d={`M${a[0]} ${a[1]}L${b[0]} ${b[1]}`} stroke="#ffd60a" strokeOpacity={0.85} strokeWidth={1 * k} strokeDasharray={`${4 * k} ${3 * k}`} pointerEvents="none" /> })}
            {cam && plan && plan.shots.length > 0 && <g pointerEvents="none">
              {plan.shots.map((x, i) => <path key={i} d={`M${x.frame.map((c) => toPhoto(cam, c).map((v) => v.toFixed(0)).join(' ')).join('L')}Z`} fill="rgba(255,255,255,.10)" stroke="#fff" strokeWidth={1.2 * k} />)}
              <path d={`M${plan.shots.map((x) => toPhoto(cam, x.target).map((v) => v.toFixed(0)).join(' ')).join('L')}`} fill="none" stroke="#f2884b" strokeWidth={2 * k} strokeLinejoin="round" />
              {plan.shots.map((x, i) => { const [px, py] = toPhoto(cam, x.target); return (
                <g key={i}>
                  <circle cx={px} cy={py} r={(i === 0 || i === plan.shots.length - 1 ? 9 : 4) * k} fill={i === 0 ? '#171918' : '#f2884b'} stroke="#fff" strokeWidth={1.2 * k} />
                  {(i === 0 || i === plan.shots.length - 1) && <text x={px} y={py + 3.4 * k} textAnchor="middle" fontSize={9 * k} fontWeight={600} fill="#fff">{i + 1}</text>}
                </g>
              ) })}
            </g>}
            {corners.length > 1 && <path d={`M${corners.map((c) => c.join(' ')).join('L')}${corners.length === 4 ? 'Z' : ''}`} fill="none" stroke="#4f5bff" strokeWidth={2 * k} strokeDasharray={`${6 * k} ${4 * k}`} pointerEvents="none" />}
            {dragAt && <path d={`M${view.x} ${dragAt[1]}H${view.x + view.w}M${dragAt[0]} ${view.y}V${view.y + view.h}`} stroke="#fff" strokeWidth={0.8 * k} strokeOpacity={0.9} pointerEvents="none" />}
            {corners.map((c, i) => (
              <g key={i} pointerEvents="none" opacity={dragAt && c === dragAt ? 0.35 : 1}>
                <circle cx={c[0]} cy={c[1]} r={11 * k} fill="#4f5bff" stroke="#fff" strokeWidth={2 * k} />
                <text x={c[0]} y={c[1] + 4 * k} textAnchor="middle" fontSize={11 * k} fontWeight={600} fill="#fff">{i + 1}</text>
              </g>
            ))}
          </svg>
          <div className="heroTop">
            <span className="pill ink">{many ? `${t('rrFace')} ${active + 1} · ` : ''}{corners.length < 4 ? `${corners.length + 1}/4 · ${t(CORNER[corners.length]!)}` : `${(many ? route?.photos : plan?.shots.length) ?? 0} ${t('rrShots')}`}</span>
            <span className="grow" />
            <button className="rbtn" aria-label={t('undo')} disabled={!corners.length} onClick={() => { setSaved(null); setCorners(corners.slice(0, -1)) }}><Undo2 size={18} /></button>
            <button className="rbtn" aria-label={t('clear')} disabled={!corners.length} onClick={() => { setSaved(null); setCorners([]) }}><RotateCcw size={18} /></button>
          </div>
          <div className="zoomBar">
            <button className="rbtn" aria-label={t('rrZoomIn')} onClick={() => zoomCentre(2)}><ZoomIn size={18} /></button>
            <button className="rbtn" aria-label={t('rrZoomOut')} disabled={!vb} onClick={() => zoomCentre(0.5)}><ZoomOut size={18} /></button>
            <button className="rbtn" aria-label={t('rrZoomFit')} disabled={!vb} onClick={() => setVb(null)}><Maximize size={16} /></button>
            {vb && <span className="pill ink mono">{(W / vb.w).toFixed(1)}×</span>}
          </div>
        </section>
      </div>
      <div className="pane">
        <div className="banner">{t('rrUntested')}</div>
        {route?.faces.flatMap((f, fi) => {
          const pre = many ? `${t('rrFace')} ${fi + 1} · ` : ''
          if (faces[fi]!.length < 4) return fi === active ? [] : [<div key={`o${fi}`} className="banner err">{pre}{t('rrFaceOpen')}</div>]
          return f.blocks.map((b) => <div key={`${fi}${b}`} className="banner err">{pre}{t(BLOCK[b])}</div>)
        })}
        {route?.warns.map((w) => <div key={w} className="banner">{t(WARN[w])}</div>)}
        <section className="card">
          <div className="row">
            <span className="muted grow">{t('rrFaces')}</span>
            <div className="chips small" role="tablist" aria-label={t('rrFaces')}>
              {faces.map((c, fi) => <button key={fi} role="tab" className="chip" aria-selected={fi === active} onClick={() => setActive(fi)}>{fi + 1}{c.length < 4 ? ` · ${c.length}/4` : ''}</button>)}
              <button className="chip" aria-label={t('rrAddFace')} disabled={faces.length >= MAX_FACES || corners.length < 4} onClick={addFace}><Plus size={16} /></button>
            </div>
            {many && <button className="rbtn" aria-label={t('rrRemoveFace')} onClick={removeFace}><Trash2 size={17} /></button>}
          </div>
        </section>
        <section className="card">
          <div className="row"><span className="grow t ellipsis">{photo.name}</span>
            <label className="btn sm">{t('rrChange')}{input}</label>
            <button className="help" aria-label={t('rrHow')} aria-expanded={help} onClick={() => setHelp(!help)}><HelpCircle size={18} /></button>
          </div>
          <div className="kv"><span>{t('rrRoofLevel')}</span><b>{level ? `${level.level >= 0 ? '+' : ''}${level.level.toFixed(2)} m` : '—'}</b></div>
          <div className="kv"><span>{t('rrCamAbove')}</span><b>{level ? `${level.cameraAbove.toFixed(2)} m` : '—'}</b></div>
          <div className="kv"><span>{t('rrPhotoTop')}</span><b>{head != null ? `${head.toFixed(1)}° ${compass(head, th)}` : '—'}</b></div>
          <div className="kv"><span>RTK fix</span><b>{meta.rtkFlag === 50 ? '✓' : '—'}</b></div>
          <div className="kv"><span>{t('rrTaken')}</span><b>{fmtDate(meta.takenAt)}</b></div>
        </section>
        {helpCard}
        <section className="card">
          <div className="seg four" role="group" aria-label={t('rrCamera')}>
            {(['wide', 'mid', 'tele'] as const).map((k) => (
              <button key={k} aria-pressed={!solar && s.lens === k} onClick={() => {
                if (solar) { setSolar(false); set({ lens: k, fix: null, module: null, lines: 'eave', distance: Math.max(MIN_CLEARANCE, Math.min(40, s.distance)), travel: null }) } else set({ lens: k, travel: null })
              }}>{k === 'wide' ? 'Wide 1x' : k === 'mid' ? '3x' : '7x'}</button>
            ))}
            <button aria-pressed={solar} onClick={() => { if (!solar) { setSolar(true); set({ ...SOLAR_DEFAULTS, pitch: s.pitch ?? SOLAR_DEFAULTS.pitch, tiles: null, lock: null, manualYaw: false, travel: null }) } }}>Thermal</button>
          </div>
          <div className="row"><span className="muted grow">{t('rrDistance')}</span><span className="pill mono">{s.distance.toFixed(1)} m</span></div>
          <input className="range" type="range" min={MIN_CLEARANCE} max={maxDistance} step={0.5} value={s.distance} onChange={(e) => set({ distance: Number(e.target.value), travel: null })} aria-label={t('rrDistance')} />
          {solar && <Stepper label={t('soModule')} value={s.module ?? 2.3} unit="m" step={0.1} min={1} max={2.6} digits={1} onChange={(v) => set({ module: Math.round(v * 10) / 10 })} />}
          {solar && <div className="kv"><span>GSD</span><b>{irGsdCm(s.distance).toFixed(1)} cm/px (≤ {IR_GSD_MAX_CM}) · MFOV {(irGsdCm(s.distance) * 3).toFixed(1)} cm</b></div>}
          <div className="row">
            <span className="muted grow">{t('rrPitch')}</span>
            <div className="seg small" role="group" aria-label={t('rrPitch')}>
              <button aria-pressed={s.pitch == null} onClick={() => set({ pitch: null, tilt: 0, travel: null })}>{t('rrOff')}</button>
              <button aria-pressed={s.pitch != null} onClick={() => { if (s.pitch == null) { const p = plan?.pitchSeen ?? 30; set({ pitch: p, tilt: Math.min(maxTilt, p), travel: null }) } }}>{t('rrOn')}</button>
            </div>
          </div>
          {s.pitch == null
            ? <Stepper label={t('rrTopAbove')} value={s.topAbove} unit="m" step={0.5} min={0} max={15} onChange={(v) => set({ topAbove: v })} />
            : <>
              <Stepper label={t('rrPitchDeg')} value={s.pitch} unit="°" step={1} min={1} max={MAX_PITCH} onChange={(v) => set({ pitch: v, tilt: s.tilt === Math.min(maxTilt, s.pitch!) ? Math.min(maxTilt, v) : s.tilt, travel: null })} />
              <SlopeButton onPitch={(v) => set({ pitch: Math.max(1, Math.min(MAX_PITCH, v)), tilt: Math.min(maxTilt, v), travel: null })} />
              {plan?.pitchSeen != null && plan.pitchSeen !== s.pitch && <button className="btn sm" onClick={() => set({ pitch: plan.pitchSeen!, tilt: s.tilt === s.pitch ? Math.min(45, plan.pitchSeen!) : s.tilt, travel: null })}>{t('rrPitchSeen')} ≈ {plan.pitchSeen}°</button>}
            </>}
          <div className="row">
            <span className="muted grow">{t('hdFix')}</span>
            <div className="seg small" role="group" aria-label={t('hdFix')}>
              <button aria-pressed={s.fix == null} onClick={() => set({ fix: null, travel: null })}>{t('rrOff')}</button>
              <button aria-pressed={s.fix != null} onClick={() => { if (s.fix == null) set({ fix: solar && s.lines === 'eave' ? 1 : 0, manualYaw: false, travel: null }) }}>{t('rrOn')}</button>
            </div>
          </div>
          {solar && s.fix == null && <div className="banner">{t('soNotYet')}</div>}
          {s.fix != null && <>
            <div className="seg four" role="group" aria-label={t('hdTurn')}>
              {[0, 1, 2, 3].map((k) => <button key={k} aria-pressed={s.fix === k} aria-label={`${k * 90}°`} onClick={() => set({ fix: k })}><ArrowUp size={18} style={{ transform: `rotate(${k * 90}deg)` }} /></button>)}
            </div>
            {route && route.photos > 0 && <div className="kv"><span>{t('rrHeading')}</span><b>{route.faces[0]!.heading.toFixed(0)}° {compass(route.faces[0]!.heading, th)} · gimbal −90°{s.pitch != null ? ` · ${t('soOff')} ${s.pitch.toFixed(0)}°` : ''}</b></div>}
          </>}
          {!s.tiles && <div className="row">
            <span className="muted grow">{t('hdLines')}</span>
            <div className="seg small" role="group" aria-label={t('hdLines')}>
              <button aria-pressed={s.lines === 'eave'} onClick={() => set({ lines: 'eave', ...(solar && s.fix != null ? { fix: 1 } : {}) })}>{t('hdEave')}</button>
              <button aria-pressed={s.lines === 'slope'} onClick={() => set({ lines: 'slope', ...(solar && s.fix != null ? { fix: 0 } : {}) })}>{t('hdSlope')}</button>
            </div>
          </div>}
          {s.fix == null && <Stepper label={t('rrTilt')} value={Math.min(maxTilt, s.tilt)} unit="°" step={s.pitch == null ? 5 : 1} min={0} max={maxTilt} onChange={(v) => set({ tilt: v, travel: null })} />}
          {solar && s.fix == null && <div className="kv"><span>Gimbal</span><b>{(-90 + Math.min(maxTilt, s.tilt)).toFixed(0)}°{s.pitch != null ? ` · ${t('soOff')} ${Math.abs(s.pitch - Math.min(maxTilt, s.tilt)).toFixed(0)}°` : ''}</b></div>}
          {glare != null && glare < GLARE_DEG && <div className="banner">{t('soGlare').replace('{a}', glare.toFixed(0))}</div>}
          {!solar && <><div className="row">
            <span className="muted grow">{t('rrTiles')}</span>
            <div className="seg small" role="group" aria-label={t('rrTiles')}>
              <button aria-pressed={s.tiles == null} onClick={() => set({ tiles: null })}>{t('rrOff')}</button>
              <button aria-pressed={s.tiles != null} onClick={() => { if (!s.tiles) set({ tiles: { length: 0.42, spacing: 0.33 } }) }}>{t('rrOn')}</button>
            </div>
          </div>
          {s.tiles && <>
            <Stepper label={t('rrTileLength')} value={s.tiles.length * 100} unit="cm" step={1} min={20} max={80} onChange={(v) => set({ tiles: { ...s.tiles!, length: v / 100, spacing: Math.min(s.tiles!.spacing, v / 100) } })} />
            <Stepper label={t('rrTileSpacing')} value={s.tiles.spacing * 100} unit="cm" step={0.5} min={10} max={Math.round(s.tiles.length * 100)} onChange={(v) => set({ tiles: { ...s.tiles!, spacing: v / 100 } })} />
          </>}
          <div className="row">
            <label className="btn sm grow"><Compass size={17} /> {t('rrLock')}
              <input type="file" accept="image/jpeg" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void lockFrom(f); e.target.value = '' }} /></label>
            {s.lock != null && <button className="btn sm" onClick={() => { set({ lock: null }); setRef(null) }}>{t('clear')}</button>}
          </div>
          {ref === 'busy' && <div className="muted">{t('reading')}</div>}
          {ref === 'error' && <div className="err">{t('rrLockBad')}</div>}
          {ref && typeof ref === 'object' && s.lock != null && plan && plan.lockTurn != null && (
            <div className="banner ok">{t('rrLocked')} {plan.heading.toFixed(1)}° ({plan.lockTurn >= 0 ? '+' : ''}{plan.lockTurn.toFixed(1)}° {t('rrFromCorners')}) · {t('rrPhotoFaced')} {ref.yaw.toFixed(1)}° {ref.angle >= 0 ? '+' : '−'} {Math.abs(ref.angle).toFixed(1)}°</div>
          )}
          {!many && s.fix == null && <div className="row">
            <span className="muted grow">{t('rrManual')}</span>
            <div className="seg small" role="group" aria-label={t('rrManual')}>
              <button aria-pressed={!s.manualYaw} onClick={() => set({ manualYaw: false })}>{t('rrOff')}</button>
              <button aria-pressed={s.manualYaw} onClick={() => set({ manualYaw: true })}>{t('rrOn')}</button>
            </div>
          </div>}
          {s.manualYaw && !many && s.fix == null && <div className="banner">{t('rrManualNote').replace('{s}', String(MANUAL_WAIT_S))}</div>}
          </>}
          <Stepper label={t('rrTrim')} value={s.trim} unit="°" step={0.1} min={-MAX_TRIM} max={MAX_TRIM} digits={1} onChange={(v) => set({ trim: Math.round(v * 10) / 10 })} />
          <div className="row">
            <label className="btn sm grow"><ScanLine size={17} /> {t('rrMeasure')}
              <input type="file" accept="image/jpeg" multiple hidden onChange={(e) => { if (e.target.files?.length) void measure(e.target.files); e.target.value = '' }} /></label>
            <button className="help" aria-label={t('rrHow')} aria-expanded={help} onClick={() => setHelp(!help)}><HelpCircle size={18} /></button>
          </div>
          {measured === 'busy' && <div className="muted">{t('reading')}</div>}
          {measured === 'error' && <div className="err">{t('cantRead')}</div>}
          {measured && typeof measured === 'object' && (
            <div className={`banner${measured.weak ? '' : ' ok'}`}>
              {t('rrMeasured')} {measured.angle >= 0 ? '+' : ''}{measured.angle.toFixed(1)}° · {measured.n} {t('rrPhotos')}{measured.n > 1 ? ` (± ${(measured.spread / 2).toFixed(1)}°)` : ''}
              {measured.weak && <div>{t('rrMeasureWeak')}</div>}
              {Math.abs(measured.angle) >= 0.1 && <button className="btn sm" onClick={() => { set({ trim: Math.round(Math.max(-MAX_TRIM, Math.min(MAX_TRIM, s.trim + measured.angle)) * 10) / 10 }); setMeasured(null) }}>{t('rrApplyTrim')} {s.trim + measured.angle >= 0 ? '+' : ''}{(s.trim + measured.angle).toFixed(1)}°</button>}
            </div>
          )}
          {route && <Stepper label={t('rrTravel')} value={route.travel} unit="m" step={1} min={Math.ceil(route.height + MIN_TRAVEL_ABOVE)} max={120} onChange={(v) => set({ travel: v })} />}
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
        {route && many && route.photos > 0 && (
          <section className="card">
            <div className="bigNum"><b className="spec">{route.photos}</b><span>{t('rrShots')} · {faces.length} {t('rrFacesN')} · ≈ {mmss(route.seconds)}</span></div>
            {route.parts.length > 1 && <div className="kv"><span>{t('rrFiles')}</span><b>{route.parts.length} · {route.partSeconds.map(mmss).join(' / ')}</b></div>}
            <div className="kv"><span>{t('rrHeight')}</span><b>{route.heightMin.toFixed(1)}–{route.height.toFixed(1)} m · {t('rrTravel')} {route.travel.toFixed(0)} m</b></div>
          </section>
        )}
        {plan && corners.length === 4 && plan.shots.length > 0 && (
          <section className="card">
            {many && <div className="t">{t('rrFace')} {active + 1}</div>}
            <div className="bigNum"><b className="spec">{plan.shots.length}</b><span>{t('rrShots')} · {plan.rows} × {plan.cols}{many ? '' : ` · ≈ ${mmss(route!.seconds)}`}</span></div>
            {!many && route!.parts.length > 1 && <div className="kv"><span>{t('rrFiles')}</span><b>{route!.parts.length} · {route!.partSeconds.map(mmss).join(' / ')}</b></div>}
            <div className="kv"><span>{t('frameSize')}</span><b>{plan.frame[0].toFixed(1)} × {plan.frame[1].toFixed(1)} m · {solar ? `${(plan.mmPerPx / 10).toFixed(1)} cm/px` : `${plan.mmPerPx.toFixed(2)} mm/px`}</b></div>
            {plan.tiles && <div className="kv"><span>{t('rrCourses')}</span><b>{plan.tiles.whole}/{plan.tiles.courses} {plan.tiles.whole === plan.tiles.courses ? '✓' : ''} · {t('rrRowStep')} {Math.round(plan.tiles.step / s.tiles!.spacing)}</b></div>}
            <div className="kv"><span>{t('rrClearance')}</span><b>{plan.clearance.toFixed(1)} m</b></div>
            <div className="kv"><span>{t('rrHeight')}</span><b>{plan.height - plan.heightMin > 0.05 ? `${plan.heightMin.toFixed(1)}–` : ''}{plan.height.toFixed(1)} m · {t('rrTravel')} {route!.travel.toFixed(0)} m</b></div>
            <div className="kv"><span>{t('rrHeading')}</span><b>{plan.heading.toFixed(0)}° {compass(plan.heading, th)} · gimbal {plan.gimbalPitch.toFixed(0)}°</b></div>
          </section>
        )}
        <section className="card">
          <label className="field"><span>{t('name')}</span><input className="input" maxLength={80} enterKeyHint="done" value={name} onChange={(e) => { setSaved(null); setName(e.target.value) }} /></label>
          {saved && <div className="banner ok">{t('exported')} {saved}</div>}
          <button className="btn primary block" disabled={!ready || !name.trim()} onClick={() => { setError(null); setPreview(true) }}><Eye size={18} /> {t('rrPreview')}</button>
        </section>
      </div>
      {preview && ready && route && cam && (
        <RoofPreview route={route} cam={cam} s={s} photo={photo.url} size={[W, H]} warns={route.warns.map((w) => [w, WARN[w]])}
          busy={busy} saved={saved} error={error} onExport={() => void send()} onClose={() => setPreview(false)} />
      )}
    </div>
  )
}
