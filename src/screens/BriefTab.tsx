import { CalendarClock, Check, CloudDownload, DoorOpen, Map as MapIcon, MapPin, Navigation, Phone, UserRound } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { Brief } from '../lib/data'
import { useT } from '../lib/i18n'
import { bboxOf, fmtDay } from '../lib/geo'
import { readJson, writeJson } from '../lib/store'
import { go } from '../lib/route'
import { SEV_COLOR } from './Top'
import { Outline } from './Outline'
import { sunAt } from '../lib/sun'

export function BriefTab({ brief }: { brief: Brief }) {
  const t = useT()
  const { asset: a, site } = brief
  const point = a.location?.coordinates ?? (site?.lon != null && site?.lat != null ? [site.lon, site.lat] as [number, number] : null)
  const phone = a.contact?.match(/\+?\d[\d\s-]{6,}\d/)?.[0]?.replace(/[\s-]/g, '')
  const fb = bboxOf(a.footprint)
  const sunPoint = fb ? [(fb[0] + fb[2]) / 2, (fb[1] + fb[3]) / 2] : point
  const sun = sunPoint ? sunAt(new Date(), sunPoint[1]!, sunPoint[0]!) : null
  const callouts = brief.notes.filter((n) => n.lat != null && n.lon != null)
    .map((n) => ({ at: [n.lon!, n.lat!] as [number, number], a: n.body.length > 17 ? `${n.body.slice(0, 16)}…` : n.body || t('notes'), b: `${n.lat!.toFixed(5)}, ${n.lon!.toFixed(5)}` }))
  return (
    <div className="cols">
      <div className="pane stick">
        <section className="stage hero">
          <Outline geom={a.footprint ?? a.location ?? null} callouts={callouts} sun={sun} />
          <div className="heroTop">
            {a.highPriority > 0 && <span className="pill ink">{a.highPriority} {t('highPriority')}</span>}
            {callouts.length > 0 && <span className="pill glass">{callouts.length} {t('notesHere')}</span>}
          </div>
        </section>
      </div>
      <div className="pane">
        <section className="actions" aria-label={t('quick')}>
          <a className="action" href={point ? `geo:${point[1]},${point[0]}?q=${point[1]},${point[0]}(${encodeURIComponent(a.name)})` : undefined} aria-disabled={!point}>
            <span className="iconTile"><Navigation size={20} /></span>{t('navigate')}</a>
          <a className="action" href={phone ? `tel:${phone}` : undefined} aria-disabled={!phone}><span className="iconTile"><Phone size={20} /></span>{t('call')}</a>
          <SaveOffline brief={brief} />
          <button className="action" onClick={() => go({ name: 'asset', assetId: a.id, tab: 'map' }, true)}><span className="iconTile"><MapIcon size={20} /></span>{t('map')}</button>
        </section>

        <section className="stats">
          <div className="stat"><b>{a.openFindings}</b><span>{t('openFindings')}</span></div>
          <div className="stat"><b style={{ color: a.highPriority ? 'var(--danger)' : undefined }}>{a.highPriority}</b><span>{t('highPriority')}</span></div>
          <div className="stat"><b>{a.inspections}</b><span>{t('inspections')}</span></div>
        </section>

        <section className="group">
          <Row icon={<MapPin size={17} />} k={t('address')} v={a.address ?? site?.address} sub={site?.name} />
          <Row icon={<DoorOpen size={17} />} k={t('access')} v={a.access} />
          <Row icon={<UserRound size={17} />} k={t('contact')} v={a.contact} />
          <Row icon={<CalendarClock size={17} />} k={t('lastInspection')} v={fmtDay(a.lastInspectionAt)} />
        </section>

        {brief.findings.length > 0 && (
          <section className="group">
            <div className="groupHead">{t('findingsList')}</div>
            {brief.findings.slice(0, 30).map((f) => (
              <div key={f.id} className="finding">
                <span className="sev" style={{ background: SEV_COLOR[f.severity] ?? 'var(--sev-info)' }} />
                <span className="grow" style={{ fontSize: 14.5 }}>{f.title ?? f.type ?? '—'}</span>
                {f.code && <span className="code">{f.code}</span>}
              </div>
            ))}
          </section>
        )}
      </div>
    </div>
  )
}

function Row({ icon, k, v, sub }: { icon: ReactNode; k: string; v: string | null | undefined; sub?: string | null }) {
  return (
    <div className="infoRow">
      <span className="ic">{icon}</span>
      <div className="grow"><div className="k">{k}{sub ? ` · ${sub}` : ''}</div><div className="v">{v || '—'}</div></div>
    </div>
  )
}

/** keeps the brief (kept on every visit anyway) and the map around the asset for use without signal */
function SaveOffline({ brief }: { brief: Brief }) {
  const t = useT()
  const key = `offline:${brief.asset.id}`
  const [saved, setSaved] = useState(Boolean(readJson(key)))
  const [prog, setProg] = useState<string | null>(null)
  const box = bboxOf(brief.asset.footprint) ?? (brief.asset.location ? bboxOf(brief.asset.location) : null)
    ?? (brief.site?.lon != null && brief.site?.lat != null ? [brief.site.lon, brief.site.lat, brief.site.lon, brief.site.lat] as [number, number, number, number] : null)
  const run = async () => {
    if (!box) return
    setProg('0%')
    try {
      const { saveArea } = await import('../lib/tiles')
      await saveArea(box, (d, n) => setProg(`${Math.round((d / n) * 100)}%`))
      writeJson(key, { bbox: box })
      setSaved(true)
    } finally { setProg(null) }
  }
  return (
    <button className="action" disabled={!box || Boolean(prog)} onClick={() => void run()}>
      <span className="iconTile" style={saved ? { background: 'var(--ink)', color: '#fff' } : undefined}>{saved ? <Check size={20} /> : <CloudDownload size={20} />}</span>
      {prog ?? (saved ? t('savedOffline') : t('offlineShort'))}
    </button>
  )
}
