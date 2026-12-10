import { Building2, Flame, HelpCircle, Mountain, PanelTop, Route } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { CAMERAS, MISSIONS, type Mission } from '../lib/flight'
import { useLang } from '../lib/i18n'
import { Illus } from './Illus'

const ICON: Record<Mission['icon'], ReactNode> = {
  roof: <PanelTop size={18} />, pile: <Mountain size={18} />, thermal: <Flame size={18} />, facade: <Building2 size={18} />,
}

/** How to set up the mission in Pilot 2 / FlightHub 2 for this kind of job: one card per setting, with a drawing. */
export function FlightTab({ suggested }: { suggested?: Mission['key'] }) {
  const lang = useLang()
  const L = (x: [string, string]) => x[lang === 'th' ? 0 : 1]
  const [key, setKey] = useState<string>(suggested ?? 'roof')
  const [open, setOpen] = useState<string | null>(null)
  const m = MISSIONS.find((x) => x.key === key) ?? MISSIONS[0]!
  return (
    <>
    <div className="chips" role="tablist">
      {MISSIONS.map((x) => (
        <button key={x.key} role="tab" aria-selected={x.key === key} className="chip" onClick={() => { setKey(x.key); setOpen(null) }}>
          {ICON[x.icon]}<span>{L(x.name)}</span>
        </button>
      ))}
    </div>
    <div className="cols wideLeft">
      <div className="pane">
        <div className="routeType"><Route size={18} /><span className="muted grow">{lang === 'th' ? 'ชนิดภารกิจใน Pilot 2' : 'Mission type in Pilot 2'}</span><b>{L(m.route)}</b></div>
        <div className="group params grid">
          {m.params.map((p) => {
            const id = `${m.key}:${p.key}`
            return (
              <article key={id} className="param">
                <div className="illus"><Illus kind={p.illus} /></div>
                <div className="paramBody">
                  <span className="paramLabel">{L(p.label)}</span>
                  <b className="paramValue">{L(p.value)}</b>
                  {open === id && <p className="paramWhy">{L(p.why)}{p.source && <span className="paramSrc">{L(p.source)}</span>}</p>}
                </div>
                <button className="help" aria-label={lang === 'th' ? 'ทำไม' : 'Why'} aria-expanded={open === id} onClick={() => setOpen(open === id ? null : id)}><HelpCircle size={18} /></button>
              </article>
            )
          })}
        </div>
      </div>
      <div className="pane stick tall">
        <GsdCalc />
        <p className="muted" style={{ margin: '0 4px' }}>{lang === 'th' ? 'ค่าเริ่มต้นสำหรับวางแผน — ปรับตามหน้างาน ความปลอดภัย และกฎการบินในพื้นที่' : 'Starting values for planning — adjust to the site, safety and local flight rules'}</p>
      </div>
    </div>
    </>
  )
}

function GsdCalc() {
  const lang = useLang()
  const [cam, setCam] = useState(CAMERAS[0]!.key)
  const [alt, setAlt] = useState(50)
  const c = CAMERAS.find((x) => x.key === cam)!
  const gsd = alt * c.ratio
  return (
    <section className="card">
      <div className="row"><span className="muted grow">{lang === 'th' ? 'GSD จากความสูงบิน' : 'GSD from altitude'}</span><span className="pill mono">{alt} m</span></div>
      <div className="bigNum xl"><b className="spec">{gsd.toFixed(2)}</b><span>cm/px</span></div>
      <div className="bar"><i style={{ width: `${((alt - 15) / 105) * 100}%` }} /></div>
      <input className="range" type="range" min={15} max={120} step={1} value={alt} onChange={(e) => setAlt(Number(e.target.value))} aria-label={lang === 'th' ? 'ความสูง' : 'Altitude'} />
      <div className="chips small">
        {CAMERAS.map((x) => <button key={x.key} className="chip" aria-selected={x.key === cam} onClick={() => setCam(x.key)}>{x.name}</button>)}
      </div>
      <div className="kv"><span>{lang === 'th' ? 'เห็นรอยเล็กสุด ≈ 3 พิกเซล' : 'Smallest visible ≈ 3 pixels'}</span><b>{(gsd * 3).toFixed(1)} cm</b></div>
      <span className="muted">{c.source[lang === 'th' ? 0 : 1]}</span>
    </section>
  )
}
