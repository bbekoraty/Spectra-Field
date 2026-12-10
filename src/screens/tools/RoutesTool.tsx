import { Download, Plus, Route as RouteIcon, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { useT } from '../../lib/i18n'
import { addRoute, fileName, removeRoute, routeFile, routes, saveToDevice, type RouteItem } from '../../lib/library'
import { fmtDay, fmtM, type LonLat } from '../../lib/geo'

/** The route drawn to scale, north up: the line flown, where it starts (filled dot) and ends (ring). */
function RouteDrawing({ points, area }: { points: LonLat[]; area: LonLat[] | null }) {
  const W = 400, H = 240, PAD = 28
  const all = [...points, ...(area ?? [])]
  if (!all.length) return <svg viewBox={`0 0 ${W} ${H}`} />
  const lat0 = all.reduce((s, p) => s + p[1], 0) / all.length
  const kx = Math.cos((lat0 * Math.PI) / 180)
  const xs = all.map((p) => p[0] * kx), ys = all.map((p) => p[1])
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys)
  const s = Math.min((W - PAD * 2) / Math.max(maxX - minX, 1e-6), (H - PAD * 2) / Math.max(maxY - minY, 1e-6))
  const ox = (W - (maxX - minX) * s) / 2, oy = (H - (maxY - minY) * s) / 2
  const P = (p: LonLat) => `${(ox + (p[0] * kx - minX) * s).toFixed(1)} ${(H - oy - (p[1] - minY) * s).toFixed(1)}`
  const a = points[0]!, b = points[points.length - 1]!
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      {area && area.length > 2 && <path d={`M${area.map(P).join('L')}Z`} fill="rgba(79,91,255,.1)" stroke="#4f5bff" strokeWidth={1} strokeDasharray="4 4" />}
      {points.length > 1 && <path d={`M${points.map(P).join('L')}`} fill="none" stroke="#171918" strokeWidth={1.4} strokeLinejoin="round" />}
      <circle cx={P(a).split(' ')[0]} cy={P(a).split(' ')[1]} r={5} fill="#171918" />
      {points.length > 1 && <circle cx={P(b).split(' ')[0]} cy={P(b).split(' ')[1]} r={5} fill="#fff" stroke="#171918" strokeWidth={2} />}
    </svg>
  )
}

/** Flight routes brought in from a file, given a name, and sent out again under that name for Pilot 2 to pick up. */
export function RoutesTool() {
  const t = useT()
  const items = routes.use()
  const [draft, setDraft] = useState<{ file: File; name: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<{ route: RouteItem; name: string; sure: boolean; saved: string | null } | null>(null)

  const bring = async () => {
    if (!draft) return
    setBusy(true); setError(null)
    try { await addRoute(draft.file, draft.name); setDraft(null) } catch { setError(t('cantRead')) } finally { setBusy(false) }
  }
  const rename = () => { if (open && open.name.trim() && open.name.trim() !== open.route.name) { routes.patch(open.route.id, { name: open.name.trim() }); setOpen({ ...open, route: { ...open.route, name: open.name.trim() } }) } }
  const send = async () => {
    if (!open) return
    setBusy(true); setError(null)
    try {
      const name = open.name.trim() || open.route.name
      if (name !== open.route.name) routes.patch(open.route.id, { name })
      const blob = await routeFile(open.route.id)
      if (!blob) throw new Error('gone')
      const where = await saveToDevice(fileName(name, open.route.ext), blob)
      setOpen({ ...open, route: { ...open.route, name }, saved: where })
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  return <>
    {!items.length && <div className="empty"><RouteIcon size={28} />{t('noRoutes')}<span className="muted">{t('routeKinds')} · {t('onDeviceOnly')}</span></div>}
    {items.length > 0 && (
      <div className="list2">
        {items.map((r) => (
          <button key={r.id} className="routeCard" onClick={() => { setError(null); setOpen({ route: r, name: r.name, sure: false, saved: null }) }}>
            <div className="stage"><RouteDrawing points={r.points} area={r.area} /></div>
            <div className="routeFoot">
              <div className="t">{r.name}</div>
              <div className="d"><span className="mono">{r.ext.toUpperCase()}</span> · {r.count} {t('waypoints')} · {fmtM(r.lengthM)} · {fmtDay(r.addedAt)}</div>
            </div>
          </button>
        ))}
      </div>
    )}
    <label className="btn primary fab"><Plus size={18} /> {t('importRoute')}
      <input type="file" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) { setError(null); setDraft({ file: f, name: f.name.replace(/\.[^.]+$/, '') }) } e.target.value = '' }} /></label>

    {draft && <>
      <div className="scrim" onClick={() => !busy && setDraft(null)} />
      <section className="sheet" role="dialog" aria-label={t('importRoute')}>
        <span className="grabber" />
        <div className="row"><h2 className="grow">{t('importRoute')}</h2><button className="rbtn" aria-label={t('cancel')} disabled={busy} onClick={() => setDraft(null)}><X size={18} /></button></div>
        <label className="field"><span>{t('name')}</span><input className="input" maxLength={80} enterKeyHint="done" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
        <div className="muted">{t('file')}: {draft.file.name}</div>
        {error && <div className="err">{error}</div>}
        <button className="btn primary block" disabled={busy || !draft.name.trim()} onClick={() => void bring()}>{busy ? t('reading') : t('save')}</button>
      </section>
    </>}

    {open && <>
      <div className="scrim" onClick={() => { rename(); setOpen(null) }} />
      <section className="sheet" role="dialog" aria-label={open.route.name}>
        <span className="grabber" />
        <div className="row"><h2 className="grow">{t('toolRoutes')}</h2><button className="rbtn" aria-label={t('back')} onClick={() => { rename(); setOpen(null) }}><X size={18} /></button></div>
        <label className="field"><span>{t('name')}</span><input className="input" maxLength={80} enterKeyHint="done" value={open.name} onChange={(e) => setOpen({ ...open, name: e.target.value, saved: null })} onBlur={rename} /></label>
        <div className="kv"><span>{t('file')}</span><b>{fileName(open.name.trim() || open.route.name, open.route.ext)}</b></div>
        <div className="kv"><span>{t('routeLength')}</span><b>{fmtM(open.route.lengthM)} · {open.route.count} {t('waypoints')}</b></div>
        {open.saved && <div className="banner ok">{t('exported')} {open.saved}</div>}
        {error && <div className="err">{error}</div>}
        <button className="btn primary block" disabled={busy} onClick={() => void send()}><Download size={18} /> {t('exportRoute')}</button>
        <button className={`btn block${open.sure ? ' danger' : ''}`} onClick={() => { if (!open.sure) setOpen({ ...open, sure: true }); else { void removeRoute(open.route); setOpen(null) } }}><Trash2 size={17} /> {open.sure ? t('removeSure') : t('remove')}</button>
      </section>
    </>}
  </>
}
