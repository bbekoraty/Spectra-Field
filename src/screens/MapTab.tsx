import { LocateFixed, MapPinPlus, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { removeMark, sendOutbox, type Brief, type Mark } from '../lib/data'
import { enqueue, useOnline, useOutbox, uuid, type MarkKind, type OutMark } from '../lib/store'
import { useT, type Key } from '../lib/i18n'
import { bboxOf } from '../lib/geo'
import { offlineStyle, registerOffline } from '../lib/tiles'

/** what a team wants the next team to know about a site, by kind: the sign on the pin and its colour */
export const MARK: Record<MarkKind, { sign: string; color: string; label: Key }> = {
  takeoff: { sign: 'H', color: '#2f8f63', label: 'mkTakeoff' },
  hazard: { sign: '!', color: '#c2410c', label: 'mkHazard' },
  nofly: { sign: '×', color: '#e5484d', label: 'mkNofly' },
  access: { sign: '→', color: '#4f5bff', label: 'mkAccess' },
  other: { sign: '•', color: '#5d615f', label: 'mkOther' },
}
const KINDS = Object.keys(MARK) as MarkKind[]

/** The asset outline, the site, notes with a position and the person's own position, on an open basemap kept offline. */
export function MapTab({ brief, onSaved }: { brief: Brief; onSaved?(): void }) {
  const t = useT()
  const online = useOnline()
  const outbox = useOutbox()
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<maplibregl.Map | null>(null)
  const me = useRef<maplibregl.Marker | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [placing, setPlacing] = useState(false)
  const [draft, setDraft] = useState<{ at: [number, number]; kind: MarkKind; label: string } | null>(null)
  const placingRef = useRef(false)
  placingRef.current = placing
  const pins = useRef<maplibregl.Marker[]>([])
  const a = brief.asset
  const box = bboxOf(a.footprint) ?? bboxOf(a.location)
    ?? (brief.site?.lon != null && brief.site?.lat != null ? [brief.site.lon, brief.site.lat, brief.site.lon, brief.site.lat] as [number, number, number, number] : null)

  useEffect(() => {
    let gone = false
    registerOffline()
    // without signal and nothing kept yet: a plain background, so the outline and notes still show
    const plain = { version: 8 as const, sources: {}, layers: [{ id: 'bg', type: 'background' as const, paint: { 'background-color': '#e7e8e6' } }] }
    offlineStyle().catch(() => { setNote(t('mapNeedsSignal')); return plain }).then((style) => {
      if (gone || !el.current) return
      const m = new maplibregl.Map({ container: el.current, style, attributionControl: false,
        ...(box ? { bounds: [[box[0], box[1]], [box[2], box[3]]] as [[number, number], [number, number]], fitBoundsOptions: { padding: 60, maxZoom: 18 } } : { center: [100.5, 13.75], zoom: 5 }) })
      map.current = m
      m.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'top-right')
      m.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left')
      m.on('click', (e) => { if (placingRef.current) { setPlacing(false); setDraft({ at: [e.lngLat.lng, e.lngLat.lat], kind: 'takeoff', label: '' }) } })
      m.on('load', () => {
        setReady(true)
        if (a.footprint) {
          m.addSource('asset', { type: 'geojson', data: { type: 'Feature', geometry: a.footprint, properties: {} } })
          m.addLayer({ id: 'asset-fill', type: 'fill', source: 'asset', paint: { 'fill-color': '#4f5bff', 'fill-opacity': 0.12 } })
          m.addLayer({ id: 'asset-line', type: 'line', source: 'asset', paint: { 'line-color': '#4f5bff', 'line-width': 2.5 } })
        } else if (a.location) {
          new maplibregl.Marker({ color: '#4f5bff' }).setLngLat(a.location.coordinates).addTo(m)
        }
        const pts = brief.notes.filter((n) => n.lat != null && n.lon != null)
        if (pts.length) {
          m.addSource('notes', { type: 'geojson', data: { type: 'FeatureCollection', features: pts.map((n) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [n.lon!, n.lat!] }, properties: { body: n.body.slice(0, 80) } })) } })
          m.addLayer({ id: 'notes', type: 'circle', source: 'notes', paint: { 'circle-radius': 7, 'circle-color': '#171918', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.5 } })
          m.on('click', 'notes', (e) => {
            const f = e.features?.[0]
            if (f) new maplibregl.Popup({ closeButton: false }).setLngLat(e.lngLat).setText(String(f.properties?.body ?? '')).addTo(m)
          })
        }
      })
    })
    return () => { gone = true; setReady(false); map.current?.remove(); map.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a.id])

  // site marks: the ones SPECTRA has, and the ones still waiting on this device (drawn hollow)
  const waiting = outbox.filter((o): o is OutMark => o.kind === 'mark' && o.buildingId === a.id)
  const marks: Array<Mark & { waiting?: boolean }> = [
    ...waiting.map((o) => ({ id: o.id, kind: o.type, label: o.label, lat: o.lat, lon: o.lon, byMe: true, waiting: true })),
    ...(brief.marks ?? []).filter((x) => !waiting.some((o) => o.id === x.id)),
  ]
  const marksKey = marks.map((x) => `${x.id}${x.waiting ? 'w' : ''}`).join()
  useEffect(() => {
    const m = map.current
    if (!m || !ready) return
    pins.current.forEach((p) => p.remove())
    pins.current = marks.map((x) => {
      const k = MARK[x.kind] ?? MARK.other
      const pin = document.createElement('div')
      pin.className = `pin${x.waiting ? ' waiting' : ''}`
      pin.style.setProperty('--c', k.color)
      pin.textContent = k.sign
      const box = document.createElement('div')
      box.className = 'pinPop'
      const head = document.createElement('b'); head.textContent = t(k.label); box.append(head)
      if (x.label) { const d = document.createElement('div'); d.textContent = x.label; box.append(d) }
      if (x.waiting) { const d = document.createElement('div'); d.className = 'muted'; d.textContent = t('pending'); box.append(d) }
      if (x.byMe && !x.waiting && online) {
        const del = document.createElement('button'); del.className = 'btn sm'; del.textContent = t('remove')
        del.onclick = () => { del.disabled = true; void removeMark(x.id).then(() => onSaved?.(), (e: Error) => setError(e.message)) }
        box.append(del)
      }
      return new maplibregl.Marker({ element: pin, anchor: 'center' }).setLngLat([x.lon, x.lat]).setPopup(new maplibregl.Popup({ closeButton: false, offset: 16 }).setDOMContent(box)).addTo(m)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, marksKey, online])

  const saveMark = async () => {
    if (!draft) return
    await enqueue({ kind: 'mark', id: uuid(), projectId: a.projectId, buildingId: a.id, type: draft.kind, label: draft.label.trim(), lat: draft.at[1], lon: draft.at[0] })
    setDraft(null)
    void sendOutbox().then((n) => { if (n) onSaved?.() })
  }

  const locate = () => navigator.geolocation.getCurrentPosition((p) => {
    const m = map.current
    if (!m) return
    const ll: [number, number] = [p.coords.longitude, p.coords.latitude]
    me.current ??= new maplibregl.Marker({ color: '#f2884b' })
    me.current.setLngLat(ll).addTo(m)
    m.easeTo({ center: ll, zoom: Math.max(m.getZoom(), 16) })
  }, (e) => setError(e.message), { enableHighAccuracy: true, timeout: 20000 })

  return <>
    <div className="map">
      <div ref={el} style={{ position: 'absolute', inset: 0 }} />
      <div className="legend">
        {a.footprint ? <span><i style={{ background: 'rgba(79,91,255,.25)', border: '2px solid #4f5bff' }} />{t('outline')}</span> : <span>{t('noOutline')}</span>}
        <span><i style={{ background: '#171918', borderRadius: 12 }} />{t('notesHere')}</span>
        <span><i style={{ background: '#f2884b', borderRadius: 12 }} />{t('myLocation')}</span>
        {marks.length > 0 && <span><i style={{ background: '#2f8f63', borderRadius: 12 }} />{t('marks')}</span>}
      </div>
      {placing && <div className="mapHint">{t('markTap')}<button className="rbtn" aria-label={t('cancel')} onClick={() => setPlacing(false)}><X size={16} /></button></div>}
      {brief.canWrite && !placing && <button className="btn sm mapAdd" onClick={() => setPlacing(true)}><MapPinPlus size={18} /> {t('addMark')}</button>}
      <button className="btn primary sm mapFab" onClick={locate}><LocateFixed size={18} /> {t('myLocation')}</button>
    </div>
    {draft && <>
      <div className="scrim" onClick={() => setDraft(null)} />
      <section className="sheet" role="dialog" aria-label={t('addMark')}>
        <span className="grabber" />
        <div className="row"><h2 className="grow">{t('addMark')}</h2><button className="rbtn" aria-label={t('cancel')} onClick={() => setDraft(null)}><X size={18} /></button></div>
        <div className="chips small" role="tablist">
          {KINDS.map((k) => (
            <button key={k} role="tab" className="chip" aria-selected={draft.kind === k} onClick={() => setDraft({ ...draft, kind: k })}>
              <span className="pin mini" style={{ ['--c' as string]: MARK[k].color }}>{MARK[k].sign}</span>{t(MARK[k].label)}
            </button>
          ))}
        </div>
        <label className="field"><span>{t('markLabel')}</span><input className="input" maxLength={120} enterKeyHint="done" value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} /></label>
        <div className="muted mono">{draft.at[1].toFixed(6)}, {draft.at[0].toFixed(6)}</div>
        <button className="btn primary block" onClick={() => void saveMark()}>{t('save')}</button>
      </section>
    </>}
    {note && <div className="muted">{note}</div>}
    {error && <div className="err">{error}</div>}
  </>
}
