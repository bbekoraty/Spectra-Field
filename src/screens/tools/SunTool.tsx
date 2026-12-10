import { LocateFixed, Sunrise, Sunset } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useLang, useT } from '../../lib/i18n'
import { usePosition } from '../../lib/position'
import { sunAt, sunTimes } from '../../lib/sun'
import { fmtClock, fmtDate } from '../../lib/geo'

const DIRS: Array<[th: string, en: string]> = [['เหนือ', 'N'], ['ตะวันออกเฉียงเหนือ', 'NE'], ['ตะวันออก', 'E'], ['ตะวันออกเฉียงใต้', 'SE'], ['ใต้', 'S'], ['ตะวันตกเฉียงใต้', 'SW'], ['ตะวันตก', 'W'], ['ตะวันตกเฉียงเหนือ', 'NW']]
export const compass = (az: number, th: boolean) => DIRS[Math.round((((az % 360) + 360) % 360) / 45) % 8]![th ? 0 : 1]

/** Where the sun is and where shadows fall, at the device's position, now or at a time picked on the slider. */
export function SunTool() {
  const t = useT()
  const th = useLang() === 'th'
  const { pos, at, busy, error, locate } = usePosition()
  const [now, setNow] = useState(() => new Date())
  const [pick, setPick] = useState<number | null>(null)   // minutes into today; null follows the clock
  useEffect(() => { const id = setInterval(() => setNow(new Date()), 30000); return () => clearInterval(id) }, [])
  useEffect(() => { if (!pos) locate() }, [pos, locate])

  const when = useMemo(() => (pick == null ? now : new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, pick)), [pick, now])
  const day = useMemo(() => {
    if (!pos) return null
    const times = sunTimes(now, pos.lat, pos.lon)
    const path: Array<[number, number]> = []
    for (let m = 0; m <= 1440; m += 10) {
      const s = sunAt(new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, m), pos.lat, pos.lon)
      if (s.elevation > -1) path.push([s.azimuth, s.elevation])
    }
    return { times, path }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos, now.toDateString()])

  if (!pos || !day) {
    return (
      <div className="empty">
        <LocateFixed size={28} />{busy ? t('locating') : t('needPosition')}
        {error && <div className="err">{error}</div>}
        <button className="btn primary" disabled={busy} onClick={locate}><LocateFixed size={18} /> {t('getPosition')}</button>
      </div>
    )
  }
  const sun = sunAt(when, pos.lat, pos.lon)
  const up = sun.elevation > 0
  const left = day.times.set ? day.times.set.getTime() - now.getTime() : 0
  const beforeDawn = day.times.rise ? now.getTime() < day.times.rise.getTime() : false
  const shadow = up ? 10 / Math.tan((sun.elevation * Math.PI) / 180) : null
  const minutes = pick ?? now.getHours() * 60 + now.getMinutes()

  // the dial: north up, the horizon on the rim, straight overhead in the middle
  const C = 150, RIM = 112
  const P = (az: number, el: number) => { const r = RIM * (1 - Math.max(el, 0) / 90), a = (az * Math.PI) / 180; return [C + r * Math.sin(a), C - r * Math.cos(a)] as const }
  const [sx, sy] = P(sun.azimuth, sun.elevation)
  const sh = ((sun.azimuth + 180) * Math.PI) / 180
  const shLen = up ? Math.min(RIM - 8, 26 + 60 / Math.max(Math.tan((sun.elevation * Math.PI) / 180), 0.35)) : 0
  return (
    <div className="cols">
      <div className="pane stick">
        <section className="stage hero dial">
          <svg viewBox="0 0 300 300" preserveAspectRatio="xMidYMid meet" role="img" aria-label={t('toolSun')}>
            <circle cx={C} cy={C} r={RIM} fill="rgba(255,255,255,.55)" stroke="#171918" strokeOpacity={0.18} />
            <circle cx={C} cy={C} r={RIM * (2 / 3)} fill="none" stroke="#171918" strokeOpacity={0.08} />
            <circle cx={C} cy={C} r={RIM / 3} fill="none" stroke="#171918" strokeOpacity={0.08} />
            {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => { const [x1, y1] = P(a, 0), [x2, y2] = P(a, a % 90 ? 4 : 8); return <path key={a} d={`M${x1} ${y1}L${x2} ${y2}`} stroke="#171918" strokeOpacity={0.35} /> })}
            {(th ? ['น', 'ตอ', 'ต', 'ตต'] : ['N', 'E', 'S', 'W']).map((l, i) => { const a = (i * 90 * Math.PI) / 180; return <text key={l} x={C + (RIM + 16) * Math.sin(a)} y={C - (RIM + 16) * Math.cos(a) + 4.5} textAnchor="middle" fontSize={13} fontWeight={i ? 400 : 600} fill={i ? '#5d615f' : '#171918'}>{l}</text> })}
            {day.path.length > 1 && <path d={day.path.map(([a, e], i) => `${i ? 'L' : 'M'}${P(a, e).map((v) => v.toFixed(1)).join(' ')}`).join(' ')} fill="none" stroke="#f2884b" strokeWidth={1.6} strokeDasharray="1 5" strokeLinecap="round" />}
            {up && <>
              <path d={`M${C} ${C}L${C + shLen * Math.sin(sh)} ${C - shLen * Math.cos(sh)}`} stroke="#171918" strokeWidth={7} strokeLinecap="round" strokeOpacity={0.22} />
              <path d={`M${C} ${C}L${sx} ${sy}`} stroke="#f2884b" strokeWidth={1} strokeOpacity={0.6} />
            </>}
            <rect x={C - 7} y={C - 7} width={14} height={14} rx={3} fill="#171918" />
            <circle cx={sx} cy={sy} r={11} fill={up ? '#f2884b' : '#c9ccca'} stroke="#fff" strokeWidth={2.5} />
          </svg>
        </section>
      </div>
      <div className="pane">
        <section className="stats">
          <div className="stat"><b className="mono">{fmtClock(day.times.rise)}</b><span><Sunrise size={13} /> {t('sunrise')}</span></div>
          <div className="stat"><b className="mono">{fmtClock(day.times.set)}</b><span><Sunset size={13} /> {t('sunset')}</span></div>
          <div className="stat">
            <b className="mono">{beforeDawn || left <= 0 ? '—' : `${Math.floor(left / 3600000)}:${String(Math.floor((left % 3600000) / 60000)).padStart(2, '0')}`}</b>
            <span>{beforeDawn ? t('beforeDawn') : left <= 0 ? t('dark') : t('lightLeft')}</span>
          </div>
        </section>
        <section className="card">
          <div className="row">
            <span className="muted grow">{t('time')}</span>
            <span className="pill mono">{fmtClock(when)}</span>
            <button className="btn sm" disabled={pick == null} onClick={() => setPick(null)}>{t('now')}</button>
          </div>
          <input className="range" type="range" min={0} max={1439} step={5} value={minutes} onChange={(e) => setPick(Number(e.target.value))} aria-label={t('time')} />
          {up ? <>
            <div className="kv"><span>{t('sunDir')}</span><b>{Math.round(sun.azimuth)}° {compass(sun.azimuth, th)}</b></div>
            <div className="kv"><span>{t('sunHeight')}</span><b>{sun.elevation.toFixed(0)}°</b></div>
            <div className="kv"><span>{t('shadowDir')}</span><b>{Math.round((sun.azimuth + 180) % 360)}° {compass(sun.azimuth + 180, th)}</b></div>
            <div className="kv"><span>{t('shadowLen')}</span><b>{shadow! > 200 ? '> 200 m' : `${shadow!.toFixed(1)} m`}</b></div>
          </> : <div className="kv"><span>{t('sunDown')}</span></div>}
        </section>
        <button className="posRow" disabled={busy} onClick={locate}>
          <LocateFixed size={18} />
          <span className="grow">
            <div className="muted" style={{ fontSize: 12 }}>{busy ? t('locating') : `${t('positionFrom')} ${fmtDate(at)}`}</div>
            <div className="mono" style={{ fontSize: 14 }}>{pos.lat.toFixed(5)}, {pos.lon.toFixed(5)}{pos.acc != null ? ` ±${pos.acc} m` : ''}</div>
          </span>
        </button>
        {error && <div className="err">{error}</div>}
      </div>
    </div>
  )
}
