import { Eye, HelpCircle, ImagePlus, Minus, Plus, RotateCcw, Undo2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { useLang, useT, type Key } from '../../lib/i18n'
import { addRoute, fileName, saveToDevice } from '../../lib/library'
import { readPhotoMeta, type PhotoMeta } from '../../lib/photoMeta'
import { DEFAULTS, MAX_PITCH, MIN_CLEARANCE, MIN_TRAVEL_ABOVE, cameraOf, photoHeading, planRoof, roofKmz, roofLevel, toPhoto, type Block, type Px, type Settings, type Warn } from '../../lib/roofRoute'
import { fmtDate } from '../../lib/geo'
import { compass } from './SunTool'
import { RoofPreview } from './RoofPreview'

const CORNER: Key[] = ['rrEaveL', 'rrEaveR', 'rrRidgeR', 'rrRidgeL']
const BLOCK: Record<Block, Key> = { 'no-laser': 'rrNoLaser', 'no-rel-alt': 'rrNoRelAlt', 'no-position': 'rrNoPosition', 'no-camera': 'rrNoCamera', corners: 'rrBadCorners', order: 'rrBadOrder', clearance: 'rrTooClose', travel: 'rrTravelLow', empty: 'rrBadCorners' }
const WARN: Record<Warn, Key> = { 'no-rtk': 'rrNoRtk', tilted: 'rrTilted', 'other-day': 'rrOtherDay', many: 'rrMany', 'not-wide': 'rrNotWide', 'pitch-doubt': 'rrPitchDoubt' }
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/** A number changed by − / + only, so the remote's keyboard is never needed. */
function Stepper({ label, value, unit, step, min, max, onChange }: { label: string; value: number; unit: string; step: number; min: number; max: number; onChange(v: number): void }) {
  const set = (v: number) => onChange(Math.min(max, Math.max(min, Math.round(v / step) * step)))
  return (
    <div className="row stepper">
      <span className="muted grow">{label}</span>
      <button className="rbtn" aria-label={`${label} −`} disabled={value <= min} onClick={() => set(value - step)}><Minus size={18} /></button>
      <span className="pill mono">{value.toFixed(step < 1 ? 1 : 0)} {unit}</span>
      <button className="rbtn" aria-label={`${label} +`} disabled={value >= max} onClick={() => set(value + step)}><Plus size={18} /></button>
    </div>
  )
}

/**
 * Close-up route over one roof face: pick the overview photo taken straight down, tap the face's four corners, check
 * every frame drawn on the photo, export the route for DJI Pilot 2. The limits (5 m from the roof, travel height
 * 2 m above the route, no export without the laser) are fixed in lib/roofRoute.ts.
 */
export function RoofRouteTool() {
  const t = useT()
  const th = useLang() === 'th'
  const [photo, setPhoto] = useState<{ url: string; name: string; meta: PhotoMeta } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [corners, setCorners] = useState<Px[]>([])
  const [s, setS] = useState<Settings>(DEFAULTS)
  const [name, setName] = useState('')
  const [help, setHelp] = useState(false)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState<string | null>(null)
  const [preview, setPreview] = useState(false)
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<number | null>(null)
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url) }, [photo])

  const pick = async (file: File) => {
    setError(null); setSaved(null)
    try {
      const meta = await readPhotoMeta(file)
      if (!meta.width || !meta.height) throw new Error('size')
      setPhoto({ url: URL.createObjectURL(file), name: file.name, meta })
      setCorners([]); setS(DEFAULTS)
      setName(`Roof ${file.name.replace(/\.[^.]+$/, '').replace(/^DJI_/, '').slice(0, 14)}`)
    } catch { setError(t('rrNotDji')) }
  }

  const meta = photo?.meta
  const cam = useMemo(() => (meta ? cameraOf(meta) : null), [meta])
  const plan = useMemo(() => (meta ? planRoof(meta, corners, s) : null), [meta, corners, s])
  const level = meta ? roofLevel(meta) : null
  const head = meta ? photoHeading(meta) : null
  const W = meta?.width ?? 4, H = meta?.height ?? 3, k = W / 400      // k: one "screen" unit on the photo
  const ready = Boolean(plan && corners.length === 4 && !plan.blocks.length && plan.shots.length)
  const set = (p: Partial<Settings>) => { setSaved(null); setS((x) => ({ ...x, ...p })) }

  const at = (e: RPointerEvent): Px | null => {
    const m = svg.current?.getScreenCTM()
    if (!m) return null
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
    return [Math.min(W, Math.max(0, p.x)), Math.min(H, Math.max(0, p.y))]
  }
  const down = (e: RPointerEvent<SVGSVGElement>) => {
    const p = at(e)
    if (!p) return
    const near = corners.findIndex((c) => Math.hypot(c[0] - p[0], c[1] - p[1]) < 22 * k)
    if (near >= 0) { drag.current = near; e.currentTarget.setPointerCapture(e.pointerId) }
    else if (corners.length < 4) { setSaved(null); setCorners([...corners, p]) }
  }
  const move = (e: RPointerEvent) => {
    if (drag.current == null) return
    const p = at(e)
    if (p) { setSaved(null); setCorners((c) => c.map((x, i) => (i === drag.current ? p : x))) }
  }

  const send = async () => {
    if (!plan || !meta || !ready) return
    setBusy(true); setError(null)
    try {
      const title = name.trim() || 'Roof route'
      const file = new File([roofKmz(plan, s, meta) as BlobPart], fileName(title, 'kmz'), { type: 'application/vnd.google-earth.kmz' })
      await addRoute(file, title)
      setSaved(await saveToDevice(file.name, file))
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }

  const input = <input type="file" accept="image/jpeg" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void pick(f); e.target.value = '' }} />
  const helpCard = help && (
    <section className="card helpCard">
      <ol>{(['rrHelp1', 'rrHelp2', 'rrHelp3', 'rrHelp4', 'rrHelp5'] as Key[]).map((x) => <li key={x}>{t(x)}</li>)}</ol>
    </section>
  )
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
      {helpCard}
    </>
  }
  return (
    <div className="cols wideLeft">
      <div className="pane stick">
        <section className="stage hero photoStage">
          <svg ref={svg} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" onPointerDown={down} onPointerMove={move} onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }} role="img" aria-label={photo.name}>
            <image href={photo.url} width={W} height={H} />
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
            {corners.map((c, i) => (
              <g key={i} pointerEvents="none">
                <circle cx={c[0]} cy={c[1]} r={11 * k} fill="#4f5bff" stroke="#fff" strokeWidth={2 * k} />
                <text x={c[0]} y={c[1] + 4 * k} textAnchor="middle" fontSize={11 * k} fontWeight={600} fill="#fff">{i + 1}</text>
              </g>
            ))}
          </svg>
          <div className="heroTop">
            <span className="pill ink">{corners.length < 4 ? `${corners.length + 1}/4 · ${t(CORNER[corners.length]!)}` : `${plan?.shots.length ?? 0} ${t('rrShots')}`}</span>
            <span className="grow" />
            <button className="rbtn" aria-label={t('undo')} disabled={!corners.length} onClick={() => { setSaved(null); setCorners(corners.slice(0, -1)) }}><Undo2 size={18} /></button>
            <button className="rbtn" aria-label={t('clear')} disabled={!corners.length} onClick={() => { setSaved(null); setCorners([]) }}><RotateCcw size={18} /></button>
          </div>
        </section>
      </div>
      <div className="pane">
        <div className="banner">{t('rrUntested')}</div>
        {plan?.blocks.filter((b) => corners.length === 4 || (b !== 'corners' && b !== 'empty')).map((b) => <div key={b} className="banner err">{t(BLOCK[b])}</div>)}
        {plan?.warns.map((w) => <div key={w} className="banner">{t(WARN[w])}</div>)}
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
          <div className="seg">
            <button aria-pressed={s.lens === 'tele'} onClick={() => set({ lens: 'tele' })}>168 mm · 7x</button>
            <button aria-pressed={s.lens === 'mid'} onClick={() => set({ lens: 'mid' })}>70 mm · 2.9x</button>
          </div>
          <div className="row"><span className="muted grow">{t('rrDistance')}</span><span className="pill mono">{s.distance.toFixed(1)} m</span></div>
          <input className="range" type="range" min={MIN_CLEARANCE} max={40} step={0.5} value={s.distance} onChange={(e) => set({ distance: Number(e.target.value), travel: null })} aria-label={t('rrDistance')} />
          <div className="row">
            <span className="muted grow">{t('rrPitch')}</span>
            <div className="seg small" role="group" aria-label={t('rrPitch')}>
              <button aria-pressed={s.pitch == null} onClick={() => set({ pitch: null, tilt: 0, travel: null })}>{t('rrOff')}</button>
              <button aria-pressed={s.pitch != null} onClick={() => { if (s.pitch == null) { const p = plan?.pitchSeen ?? 30; set({ pitch: p, tilt: Math.min(45, p), travel: null }) } }}>{t('rrOn')}</button>
            </div>
          </div>
          {s.pitch == null
            ? <Stepper label={t('rrTopAbove')} value={s.topAbove} unit="m" step={0.5} min={0} max={15} onChange={(v) => set({ topAbove: v })} />
            : <>
              <Stepper label={t('rrPitchDeg')} value={s.pitch} unit="°" step={1} min={1} max={MAX_PITCH} onChange={(v) => set({ pitch: v, tilt: s.tilt === s.pitch ? Math.min(45, v) : s.tilt, travel: null })} />
              {plan?.pitchSeen != null && plan.pitchSeen !== s.pitch && <button className="btn sm" onClick={() => set({ pitch: plan.pitchSeen!, tilt: s.tilt === s.pitch ? Math.min(45, plan.pitchSeen!) : s.tilt, travel: null })}>{t('rrPitchSeen')} ≈ {plan.pitchSeen}°</button>}
            </>}
          <Stepper label={t('rrTilt')} value={s.tilt} unit="°" step={s.pitch == null ? 5 : 1} min={0} max={45} onChange={(v) => set({ tilt: v, travel: null })} />
          {plan && <Stepper label={t('rrTravel')} value={plan.travel} unit="m" step={1} min={Math.ceil(plan.height + MIN_TRAVEL_ABOVE)} max={120} onChange={(v) => set({ travel: v })} />}
        </section>
        {plan && corners.length === 4 && plan.shots.length > 0 && (
          <section className="card">
            <div className="bigNum"><b className="spec">{plan.shots.length}</b><span>{t('rrShots')} · {plan.rows} × {plan.cols} · ≈ {mmss(plan.seconds)}</span></div>
            <div className="kv"><span>{t('frameSize')}</span><b>{plan.frame[0].toFixed(1)} × {plan.frame[1].toFixed(1)} m · {plan.mmPerPx.toFixed(2)} mm/px</b></div>
            <div className="kv"><span>{t('rrClearance')}</span><b>{plan.clearance.toFixed(1)} m</b></div>
            <div className="kv"><span>{t('rrHeight')}</span><b>{plan.height - plan.heightMin > 0.05 ? `${plan.heightMin.toFixed(1)}–` : ''}{plan.height.toFixed(1)} m · {t('rrTravel')} {plan.travel.toFixed(0)} m</b></div>
            <div className="kv"><span>{t('rrHeading')}</span><b>{plan.heading.toFixed(0)}° {compass(plan.heading, th)} · gimbal {plan.gimbalPitch.toFixed(0)}°</b></div>
          </section>
        )}
        <section className="card">
          <label className="field"><span>{t('name')}</span><input className="input" maxLength={80} enterKeyHint="done" value={name} onChange={(e) => { setSaved(null); setName(e.target.value) }} /></label>
          {saved && <div className="banner ok">{t('exported')} {saved}</div>}
          <button className="btn primary block" disabled={!ready || !name.trim()} onClick={() => { setError(null); setPreview(true) }}><Eye size={18} /> {t('rrPreview')}</button>
        </section>
      </div>
      {preview && ready && plan && cam && (
        <RoofPreview plan={plan} cam={cam} s={s} photo={photo.url} size={[W, H]} warns={plan.warns.map((w) => [w, WARN[w]])}
          busy={busy} saved={saved} error={error} onExport={() => void send()} onClose={() => setPreview(false)} />
      )}
    </div>
  )
}
