import { useState } from 'react'
import { CAMERAS } from '../../lib/flight'
import { useLang, useT } from '../../lib/i18n'

/** What one photo covers from a given distance (a wall) or altitude (a roof), and how fine it sees. */
export function FrameTool() {
  const t = useT()
  const th = useLang() === 'th'
  const [cam, setCam] = useState(CAMERAS[0]!.key)
  const [d, setD] = useState(10)
  const c = CAMERAS.find((x) => x.key === cam)!
  const gsd = d * c.ratio                         // cm per pixel
  const w = (gsd * c.px[0]) / 100, h = (gsd * c.px[1]) / 100   // metres
  // the frame drawn to fit, with a person beside it while that still tells something
  const W = 400, H = 300, k = Math.min(250 / w, 190 / h)
  const fw = w * k, fh = h * k, x0 = (W - fw) / 2, y0 = (H - fh) / 2 - 6
  const man = 1.7 * k
  const f = (m: number) => (m >= 100 ? m.toFixed(0) : m.toFixed(1))
  return (
    <div className="cols">
      <div className="pane stick">
        <section className="stage hero">
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label={t('frameSize')}>
            <rect x={x0} y={y0} width={fw} height={fh} rx={3} fill="rgba(79,91,255,.1)" stroke="#4f5bff" strokeWidth={1.6} />
            <path d={`M${x0 + fw / 2 - 7} ${y0 + fh / 2}h14M${x0 + fw / 2} ${y0 + fh / 2 - 7}v14`} stroke="#4f5bff" strokeWidth={1} />
            <g stroke="#171918" strokeWidth={0.8} fill="none">
              <path d={`M${x0} ${y0 + fh + 14}v8M${x0} ${y0 + fh + 18}H${x0 + fw}M${x0 + fw} ${y0 + fh + 14}v8`} />
              <path d={`M${x0 - 18} ${y0}h8M${x0 - 14} ${y0}V${y0 + fh}M${x0 - 18} ${y0 + fh}h8`} />
            </g>
            <text x={x0 + fw / 2} y={y0 + fh + 36} textAnchor="middle" fontSize={13} fontFamily="var(--mono)" fill="#171918">{f(w)} m</text>
            <text x={x0 - 22} y={y0 + fh / 2} textAnchor="middle" fontSize={13} fontFamily="var(--mono)" fill="#171918" transform={`rotate(-90 ${x0 - 22} ${y0 + fh / 2})`}>{f(h)} m</text>
            {man >= 7 && man <= fh && (
              <g transform={`translate(${x0 + fw - Math.max(10, man * 0.3)} ${y0 + fh})`} stroke="#171918" strokeWidth={Math.max(1, man * 0.035)} strokeLinecap="round" fill="none">
                <circle cx={0} cy={-man * 0.91} r={man * 0.075} fill="#171918" stroke="none" />
                <path d={`M0 ${-man * 0.82}V${-man * 0.4}M0 ${-man * 0.4}L${-man * 0.11} 0M0 ${-man * 0.4}L${man * 0.11} 0M${-man * 0.15} ${-man * 0.62}L0 ${-man * 0.76}L${man * 0.15} ${-man * 0.62}`} />
              </g>
            )}
          </svg>
          {man >= 7 && man <= fh && <div className="heroTop"><span className="pill glass">{t('person')}</span></div>}
        </section>
      </div>
      <div className="pane">
        <section className="card">
          <div className="row"><span className="muted grow">{t('frameDistance')}</span><span className="pill mono">{d} m</span></div>
          <input className="range" type="range" min={2} max={120} step={1} value={d} onChange={(e) => setD(Number(e.target.value))} aria-label={t('frameDistance')} />
          <div className="chips small" role="tablist" aria-label={t('camera')}>
            {CAMERAS.map((x) => <button key={x.key} role="tab" className="chip" aria-selected={x.key === cam} onClick={() => setCam(x.key)}>{x.name}</button>)}
          </div>
        </section>
        <section className="card">
          <span className="muted">{t('frameSize')}</span>
          <div className="bigNum"><b className="spec">{f(w)} × {f(h)}</b><span>m</span></div>
          <div className="kv"><span>GSD</span><b>{gsd < 1 ? `${(gsd * 10).toFixed(1)} mm/px` : `${gsd.toFixed(2)} cm/px`}</b></div>
          <div className="kv"><span>{t('smallest')}</span><b>{gsd * 3 < 1 ? `${(gsd * 30).toFixed(1)} mm` : `${(gsd * 3).toFixed(1)} cm`}</b></div>
          <div className="kv"><span>{t('area')}</span><b>{(w * h).toFixed(w * h < 100 ? 1 : 0)} m²</b></div>
          <span className="muted">{c.px[0]} × {c.px[1]} px · {c.source[th ? 0 : 1]}</span>
        </section>
      </div>
    </div>
  )
}
