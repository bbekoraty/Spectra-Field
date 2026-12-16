import { HelpCircle, ImagePlus, Plus, X as Close } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useLang, useT } from '../../lib/i18n'
import { readPhotoMeta, type PhotoMeta } from '../../lib/photoMeta'
import { laserSpots, slopeFrom } from '../../lib/solarRoute'
import { compass } from './SunTool'
import { GuideSheet, GuideSteps } from './HelpGuide'

type Aim = { url: string; name: string; meta: PhotoMeta }
const MAX = 4

/**
 * The pitch of a roof or of solar modules from two to four photos aimed at it with the laser range finder: low on the
 * surface, high on it, and a third to the side when the first two are not straight above one another.
 */
export function SlopeTool() {
  const t = useT()
  const th = useLang() === 'th'
  const [aims, setAims] = useState<Array<Aim | null>>([null, null])
  const [help, setHelp] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const got = aims.filter((a): a is Aim => !!a)
  const read = useMemo(() => (got.length >= 2 ? laserSpots(got.map((a) => a.meta)) : null), [aims])   // eslint-disable-line react-hooks/exhaustive-deps
  const slope = read && !read.error ? slopeFrom(read.spots) : null
  const pick = async (slot: number, file: File) => {
    setError(null)
    try {
      const meta = await readPhotoMeta(file)
      setAims((a) => { const n = [...a]; if (n[slot]) URL.revokeObjectURL(n[slot]!.url); n[slot] = { url: URL.createObjectURL(file), name: file.name, meta }; return n })
    } catch { setError(t('cantRead')) }
  }
  const drop = (slot: number) => setAims((a) => { if (a[slot]) URL.revokeObjectURL(a[slot]!.url); const n = a.filter((_, i) => i !== slot); while (n.length < 2) n.push(null); return n })
  const shown = aims.every(Boolean) && aims.length < MAX ? [...aims, null] : aims
  const label = [t('slLow'), t('slHigh')]
  // the side view: a right triangle to scale
  const W = 300, H = 150, P = 26
  const k = slope ? Math.min((W - 2 * P - 44) / slope.run, (H - 2 * P) / Math.max(slope.rise, 0.01)) : 1
  return <>
    <section className="card">
      <div className="row"><span className="grow t">{t('slPick')}</span>
        <button className="help" aria-label={t('rrHow')} aria-expanded={help} onClick={() => setHelp(!help)}><HelpCircle size={18} /></button></div>
      <div className="aimRow">
        {shown.map((aim, n) => (
          <div key={n} className="thumb">
            <label className="aim">
              {aim ? <><img src={aim.url} alt={aim.name} /><span className="cross" /></> : n < 2 ? <ImagePlus size={24} /> : <><Plus size={22} /><span>{t('slMore')}</span></>}
              {(aim || n < 2) && <span className="pill ink">{label[n] ?? n + 1}</span>}
              <input type="file" accept="image/jpeg" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void pick(n, f); e.target.value = '' }} />
            </label>
            {aim && <button aria-label={`${t('clear')} ${n + 1}`} onClick={() => drop(n)}><Close size={14} /></button>}
          </div>
        ))}
      </div>
      {error && <div className="err">{error}</div>}
      {read?.error && <div className="banner err">{t(read.error === 'no-laser' ? 'frNoLaser' : read.error === 'takeoff' ? 'frTakeoff' : 'frNoRelAlt')}</div>}
      {read && !read.error && !slope && <div className="banner err">{t('slBad')}</div>}
      {read && !read.error && !read.rtk && <div className="banner">{t('slNoRtk')}</div>}
    </section>
    {slope && (
      <section className="card">
        <div className="bigNum"><b className="spec">{slope.pitch.toFixed(1)}°</b><span>± {slope.err.toFixed(1)}° · {t(slope.plane ? 'slPlane' : 'slLine')}</span></div>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('rrFromSide')} style={{ width: '100%', maxHeight: 180 }}>
          <path d={`M${P} ${H - P}H${P + slope.run * k}V${H - P - slope.rise * k}Z`} fill="rgba(79,91,255,.1)" stroke="none" />
          <path d={`M${P} ${H - P}H${P + slope.run * k}`} stroke="var(--text-2)" strokeWidth={1.4} strokeDasharray="4 4" />
          <path d={`M${P + slope.run * k} ${H - P}V${H - P - slope.rise * k}`} stroke="var(--text-2)" strokeWidth={1.4} strokeDasharray="4 4" />
          <path d={`M${P} ${H - P}L${P + slope.run * k} ${H - P - slope.rise * k}`} stroke="var(--ink)" strokeWidth={3} strokeLinecap="round" />
          <circle cx={P} cy={H - P} r={6} fill="var(--accent)" /><circle cx={P + slope.run * k} cy={H - P - slope.rise * k} r={6} fill="var(--accent)" />
          <text x={P + (slope.run * k) / 2} y={H - 8} textAnchor="middle" fontSize={12} fill="var(--text-2)">{slope.run.toFixed(2)} m</text>
          <text x={P + slope.run * k + 8} y={H - P - (slope.rise * k) / 2 + 4} fontSize={12} fill="var(--text-2)">{slope.rise.toFixed(2)} m</text>
        </svg>
        <div className="kv"><span>{t('slUp')}</span><b>{((slope.up + 360) % 360).toFixed(0)}° {compass(slope.up, th)}</b></div>
        <div className="kv"><span>{t('slAlong')}</span><b>{Math.hypot(slope.run, slope.rise).toFixed(2)} m</b></div>
        {!slope.plane && <div className="muted">{t('slLineNote')}</div>}
      </section>
    )}
    {!slope && <GuideSteps which="slope" />}
    {help && <GuideSheet which="slope" onClose={() => setHelp(false)} />}
  </>
}
