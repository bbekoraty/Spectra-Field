import { ChevronRight, Download, Eye, FileUp, HelpCircle, Images, RotateCcw, X as Close } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useT, type Key } from '../../lib/i18n'
import { addRoute, fileName, routeFile, routes, saveToDevice } from '../../lib/library'
import { readPhotoMeta } from '../../lib/photoMeta'
import { judge, photoQuality, readRouteKmz, retakeKmz, retakePlan, thermalCoverage, type FlownPhoto, type ReadRoute } from '../../lib/flightCheck'
import { photoHeading } from '../../lib/roofRoute'
import { toXY } from '../../lib/facadeRoute'
import { BATTERY_DEFAULT, BATTERY_MAX, BATTERY_MIN } from '../../lib/roofRoute'
import { fmtDay } from '../../lib/geo'
import { Stepper } from './RoofRouteTool'
import { GuideSheet, GuideSteps } from './HelpGuide'

// what a point can be: the photo verdicts, and `gap` — ground around it that no thermal photo holds a whole module of
type Verdict = 'ok' | 'missing' | 'soft' | 'turned' | 'gap'
const COLOR: Record<Verdict, string> = { ok: '#9aa09d', missing: '#e5484d', soft: '#f2884b', turned: '#e0b100', gap: '#8f6bff' }
const NAME: Record<Verdict, Key> = { ok: 'rcOk', missing: 'rcMissing', soft: 'rcSoft', turned: 'rcTurned', gap: 'rcGap' }
const WORST: Verdict[] = ['missing', 'gap', 'soft', 'turned', 'ok']
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/**
 * The route's points drawn to scale: from above for a roof, from the front for a wall (its points all stand on one
 * line seen from above). Each point coloured by the worst of its photos; `kept` draws a retake's order over it.
 */
function PointMap({ route, worst, kept }: { route: ReadRoute; worst: Verdict[]; kept?: number[] }) {
  const t = useT()
  const lat0 = route.points[0]!.lat, lon0 = route.points[0]!.lon
  const xy = route.points.map((p) => toXY(lat0, lon0, p.lat, p.lon))
  const shoot = route.points.map((p, i) => ({ p, i })).filter(({ p }) => p.pitches.length)
  // the main direction on the map, and how far the points spread across it
  const mx = shoot.reduce((s, { i }) => s + xy[i]![0], 0) / shoot.length, my = shoot.reduce((s, { i }) => s + xy[i]![1], 0) / shoot.length
  let sxx = 0, syy = 0, sxy = 0
  for (const { i } of shoot) { const dx = xy[i]![0] - mx, dy = xy[i]![1] - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy }
  const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy)
  // a wall route starts at the top left as seen facing the wall: put its first point on the left
  const f0 = xy[shoot[0]!.i]!, flip = (f0[0] - mx) * Math.cos(ang) + (f0[1] - my) * Math.sin(ang) > 0 ? -1 : 1
  const ux = flip * Math.cos(ang), uy = flip * Math.sin(ang)
  const across = Math.max(...shoot.map(({ i }) => Math.abs(-(xy[i]![0] - mx) * uy + (xy[i]![1] - my) * ux)))
  const front = across < 0.5
  const pos = (i: number): [number, number] => front ? [(xy[i]![0] - mx) * ux + (xy[i]![1] - my) * uy, route.points[i]!.height] : [xy[i]![0], xy[i]![1]]
  const ps = route.points.map((_, i) => pos(i)), use = shoot.map(({ i }) => ps[i]!)
  const x0 = Math.min(...use.map((p) => p[0])), x1 = Math.max(...use.map((p) => p[0])), y0 = Math.min(...use.map((p) => p[1])), y1 = Math.max(...use.map((p) => p[1]))
  const VW = 400, VH = 250, PAD = 18, sc = Math.min((VW - 2 * PAD) / Math.max(x1 - x0, 1), (VH - 2 * PAD) / Math.max(y1 - y0, 1))
  const X = (v: number) => (VW - (x1 - x0) * sc) / 2 + (v - x0) * sc, Y = (v: number) => VH - (VH - (y1 - y0) * sc) / 2 - (v - y0) * sc
  const r = Math.max(2.5, Math.min(7, sc * 0.35))
  const line = (ids: number[]) => ids.filter((i) => route.points[i]!.pitches.length).map((i) => `${X(ps[i]![0]).toFixed(1)} ${Y(ps[i]![1]).toFixed(1)}`).join('L')
  return (
    <svg viewBox={`0 0 ${VW} ${VH}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label={front ? t('frFront') : t('rrFromAbove')}>
      <path d={`M${line(shoot.map(({ i }) => i))}`} fill="none" stroke="#fff" strokeOpacity={kept ? 0.18 : 0.35} strokeWidth={1} />
      {kept && kept.length > 1 && <path d={`M${line(kept)}`} fill="none" stroke="#f2884b" strokeWidth={1.6} strokeDasharray="5 3" />}
      {shoot.map(({ i }) => { const on = !kept || kept.includes(i); return <circle key={i} cx={X(ps[i]![0])} cy={Y(ps[i]![1])} r={r} fill={COLOR[worst[i] ?? 'ok']} opacity={on ? 1 : 0.25} stroke={kept && on ? '#fff' : 'none'} strokeWidth={1.2} /> })}
    </svg>
  )
}

/** After the flight: the route's file and the photos it brought back; what is missing, soft or turned; a retake route. */
export function FlightCheckTool() {
  const t = useT()
  const saved = routes.use().filter((r) => r.dji)
  const [route, setRoute] = useState<{ r: ReadRoute; name: string } | null>(null)
  const [photos, setPhotos] = useState<FlownPhoto[]>([])
  const [progress, setProgress] = useState<[number, number] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pickList, setPickList] = useState(false)
  const [take, setTake] = useState<Set<Verdict>>(new Set(['missing', 'soft', 'gap']))
  const [battery, setBattery] = useState<number | null>(null)
  const [moduleLen, setModuleLen] = useState(2.3)
  const [name, setName] = useState('')
  const [help, setHelp] = useState(false)
  const [preview, setPreview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)

  const open = async (bytes: Uint8Array, label: string) => {
    setError(null); setDone(null); setPhotos([]); setPickList(false)
    try { setRoute({ r: readRouteKmz(bytes), name: label }); setName(`${label} retake`) } catch { setError(t('rcNotOurs')) }
  }
  const readPhotos = async (files: FileList) => {
    const list = Array.from(files)
    setError(null); setDone(null); setProgress([0, list.length])
    const out: FlownPhoto[] = []
    for (let n = 0; n < list.length; n++) {
      const f = list[n]!
      try {
        const m = await readPhotoMeta(f)
        let q: { sharp?: number; angle?: number; strength?: number } = {}
        try { q = await photoQuality(f) } catch { /* position is enough to count it */ }
        out.push({ name: f.name, lat: m.lat, lon: m.lon, relAlt: m.relAlt, pitch: m.gimbalPitch, heading: photoHeading(m), range: m.lrfOk ? m.lrfDistance : null,
          thermal: m.imageSource === 'InfraredCamera' || /_T\.jpe?g$/i.test(f.name), ...q })
      } catch { out.push({ name: f.name, lat: null, lon: null, relAlt: null, pitch: null }) }
      setProgress([n + 1, list.length])
    }
    setPhotos(out); setProgress(null)
  }

  // a thermal route brings back two photos from every point: the thermal ones are the ones judged
  const ir = route?.r.lens.key === 'ir'
  const used = useMemo(() => (ir ? photos.filter((p) => p.thermal) : photos), [ir, photos])
  const check = useMemo(() => (route && used.length ? judge(route.r, used) : null), [route, used])
  const cover = useMemo(() => (route && ir && used.length ? thermalCoverage(route.r, used, moduleLen) : null), [route, ir, used, moduleLen])
  const worst = useMemo(() => {
    if (!route) return []
    const w: Verdict[] = route.r.points.map(() => 'ok')
    check?.slots.forEach((s, n) => { const v = check.verdicts[n]!; if (WORST.indexOf(v) < WORST.indexOf(w[s.point]!)) w[s.point] = v })
    cover?.again.forEach((i) => { if (WORST.indexOf('gap') < WORST.indexOf(w[i]!)) w[i] = 'gap' })
    return w
  }, [route, check, cover])
  const count = (v: Verdict) => (v === 'gap' ? cover?.again.size ?? 0 : check?.verdicts.filter((x) => x === v).length ?? 0)
  const again = useMemo(() => new Set([...(check ? check.slots.filter((_, n) => take.has(check.verdicts[n]!)).map((s) => s.point) : []), ...(cover && take.has('gap') ? cover.again : [])]), [check, cover, take])
  const plan = useMemo(() => (route && again.size ? retakePlan(route.r, again, battery) : null), [route, again, battery])

  const send = async () => {
    if (!route || !plan) return
    setBusy(true); setError(null)
    try {
      const title = name.trim() || 'Retake', files = retakeKmz(route.r, again, battery)
      let last = ''
      for (let n = 0; n < files.length; n++) {
        const part = files.length > 1 ? `${title} ${n + 1}of${files.length}` : title
        const file = new File([files[n] as BlobPart], fileName(part, 'kmz'), { type: 'application/vnd.google-earth.kmz' })
        await addRoute(file, part)
        last = await saveToDevice(file.name, file)
      }
      setDone(files.length > 1 ? `${last} (${files.length})` : last)
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }

  const helpBtn = <button className="help" aria-label={t('rrHow')} aria-expanded={help} onClick={() => setHelp(!help)}><HelpCircle size={18} /></button>
  const sheet = help && <GuideSheet which="check" onClose={() => setHelp(false)} />
  const kmzInput = <input type="file" accept=".kmz,application/vnd.google-earth.kmz,application/zip,application/octet-stream" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) await open(new Uint8Array(await f.arrayBuffer()), f.name.replace(/\.kmz$/i, '')) }} />

  if (!route) {
    return <>
      <section className="card">
        <div className="row"><span className="grow t">{t('rcPickRoute')}</span>{helpBtn}</div>
        <div className="row">
          {saved.length > 0 && <button className="btn grow" onClick={() => setPickList(!pickList)}><ChevronRight size={18} /> {t('rcFromSaved')} ({saved.length})</button>}
          <label className="btn grow"><FileUp size={18} /> {t('rcFromFile')}{kmzInput}</label>
        </div>
        {error && <div className="err">{error}</div>}
      </section>
      {pickList && <section className="card list">
        {saved.map((r) => <button key={r.id} className="item" onClick={async () => { const b = await routeFile(r.id); if (b) await open(new Uint8Array(await b.arrayBuffer()), r.name) }}>
          <div className="grow" style={{ minWidth: 0 }}><div className="t">{r.name}</div><div className="d">{r.count} · {fmtDay(r.addedAt)}</div></div><ChevronRight size={18} />
        </button>)}
      </section>}
      <GuideSteps which="check" />
      {sheet}
    </>
  }

  const r = route.r
  return (
    <div className="cols wideLeft">
      <div className="pane stick">
        <section className="stage hero photoStage wallStage">
          <PointMap route={r} worst={worst} />
          <div className="heroTop"><span className="pill ink">{check ? `${count('ok')}/${check.slots.length} ✓` : `${r.photos} ${t('rrShots')}`}</span></div>
        </section>
      </div>
      <div className="pane">
        {error && <div className="banner err">{error}</div>}
        <section className="card">
          <div className="row"><span className="grow t ellipsis">{route.name}</span>
            <button className="rbtn" aria-label={t('rcOther')} onClick={() => { setRoute(null); setPhotos([]); setDone(null) }}><RotateCcw size={17} /></button>
            {helpBtn}</div>
          <div className="kv"><span>{t('rcAsked')}</span><b>{r.photos} {t('rrPhotos')} · {r.points.filter((p) => p.pitches.length).length} {t('frPoints')} · {r.lens.focal35} mm</b></div>
          <label className="btn primary block"><Images size={18} /> {photos.length ? t('rcPhotosAgain') : t('rcPickPhotos')}
            <input type="file" accept="image/jpeg" multiple hidden disabled={!!progress} onChange={(e) => { if (e.target.files?.length) void readPhotos(e.target.files); e.target.value = '' }} /></label>
          {progress && <>
            <div className="muted">{t('rcReading')} {progress[0]}/{progress[1]}</div>
            <div className="bar"><i style={{ width: `${(100 * progress[0]) / Math.max(1, progress[1])}%` }} /></div>
          </>}
        </section>
        {sheet}
        {check && <>
          <section className="card">
            <div className="bigNum"><b className="spec">{count('ok')}</b><span>/ {check.slots.length} {t('rcGood')}</span></div>
            {cover && cover.cells > 0 && <>
              <div className="kv"><span>{t('rcCover')}</span><b>{(100 * (1 - cover.open / cover.cells)).toFixed(1)} % · {cover.range!.toFixed(1)} m</b></div>
              <Stepper label={t('soModule')} value={moduleLen} unit="m" step={0.1} min={1} max={2.6} digits={1} onChange={(v) => setModuleLen(Math.round(v * 10) / 10)} />
            </>}
            {ir && used.length > 0 && cover && cover.cells === 0 && <div className="muted">{t('rcNoCover')}</div>}
            {((cover && cover.cells > 0 ? ['missing', 'gap', 'soft', 'turned'] : ['missing', 'soft', 'turned']) as Verdict[]).map((v) => (
              <div key={v} className="row">
                <span className="grow"><i className="legendDot" style={{ background: COLOR[v] }} />{t(NAME[v])} <b className="mono">{count(v)}</b></span>
                <div className="seg small" role="group" aria-label={t(NAME[v])}>
                  <button aria-pressed={!take.has(v)} onClick={() => { const n = new Set(take); n.delete(v); setTake(n); setDone(null) }}>{t('rcSkip')}</button>
                  <button aria-pressed={take.has(v)} onClick={() => { const n = new Set(take); n.add(v); setTake(n); setDone(null) }}>{t('rcRefly')}</button>
                </div>
              </div>
            ))}
            {check.unmatched.length > 0 && <div className="muted">{t('rcUnmatched').replace('{n}', String(check.unmatched.length))}</div>}
            {check.median == null && <div className="muted">{t('rcFewSharp')}</div>}
          </section>
          {check.verdicts.some((v) => v !== 'ok') && <section className="card list">
            {check.slots.map((s, n) => ({ s, v: check.verdicts[n]! })).filter(({ v }) => v !== 'ok').slice(0, 60).map(({ s, v }) => (
              <div key={`${s.point}:${s.k}`} className="item">
                <i className="legendDot" style={{ background: COLOR[v] }} />
                <div className="grow" style={{ minWidth: 0 }}><div className="t mono">{s.tag || `#${s.point + 1}`}</div><div className="d">{t(NAME[v])}{s.photo != null ? ` · ${photos[s.photo]!.name}` : ''}</div></div>
              </div>
            ))}
          </section>}
          <section className="card">
            <div className="row">
              <span className="muted grow">{t('rrBattery')}</span>
              <div className="seg small" role="group" aria-label={t('rrBattery')}>
                <button aria-pressed={battery == null} onClick={() => setBattery(null)}>{t('rrOff')}</button>
                <button aria-pressed={battery != null} onClick={() => setBattery(battery ?? BATTERY_DEFAULT)}>{t('rrOn')}</button>
              </div>
            </div>
            {battery != null && <Stepper label={t('rrBatteryMin')} value={battery} unit="min" step={1} min={BATTERY_MIN} max={BATTERY_MAX} onChange={setBattery} />}
            <label className="field"><span>{t('name')}</span><input className="input" maxLength={80} enterKeyHint="done" value={name} onChange={(e) => { setDone(null); setName(e.target.value) }} /></label>
            {done && <div className="banner ok">{t('exported')} {done}</div>}
            <button className="btn primary block" disabled={!plan || !name.trim()} onClick={() => setPreview(true)}><Eye size={18} /> {plan ? `${t('rrPreview')} · ${plan.kept.filter((i) => r.points[i]!.pitches.length).length} ${t('frPoints')}` : t('rcNothing')}</button>
          </section>
        </>}
      </div>
      {preview && plan && (
        <div className="preview" role="dialog" aria-label={t('rrPreview')}>
          <header className="previewTop">
            <h2 className="grow">{t('rrPreview')}</h2>
            <button className="rbtn" aria-label={t('back')} onClick={() => setPreview(false)}><Close size={20} /></button>
          </header>
          <div className="previewBody">
            <section className="stage photoStage previewPhoto wallStage"><PointMap route={r} worst={worst} kept={plan.kept} /></section>
            <div className="previewSide">
              <section className="card previewInfo">
                <div className="bigNum"><b className="mono">{plan.shots.filter((x) => !x.transit).length}</b><span>{t('frPoints')} · {plan.shots.reduce((s, x) => s + (x.transit ? 0 : 1 + (x.more?.length ?? 0)), 0)} {t('rrPhotos')} · ≈ {mmss(plan.seconds)}</span></div>
                {plan.parts.length > 1 && <div className="kv"><span>{t('rrFiles')}</span><b>{plan.parts.length}</b></div>}
                <div className="kv"><span>{t('rrHeight')}</span><b>{Math.min(...plan.shots.filter((x) => !x.transit).map((x) => x.height)).toFixed(1)}–{plan.height.toFixed(1)} m · {t('rrTravel')} {plan.travel.toFixed(0)} m</b></div>
                <div className="kv"><span>{t('rrAtPoint')}</span><b>{r.lens.focal35} mm · {t('rcSameNames')}</b></div>
                <div className="banner">{t('rcSameTakeoff')}</div>
                <div className="banner">{t('rrUntested')}</div>
              </section>
            </div>
          </div>
          <footer className="previewBar">
            <span className="grow" />
            {done ? <span className="banner ok previewSaved">{t('exported')} {done}</span> : error ? <span className="err">{error}</span> : null}
            <button className="btn primary" disabled={busy} onClick={() => void send()}><Download size={18} /> {t('exportRoute')}</button>
          </footer>
        </div>
      )}
    </div>
  )
}
