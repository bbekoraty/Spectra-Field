import { LocateFixed } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { Brief } from '../lib/data'
import { useT } from '../lib/i18n'
import { bboxOf } from '../lib/geo'
import { offlineStyle, registerOffline } from '../lib/tiles'

/** The asset outline, the site, notes with a position and the person's own position, on an open basemap kept offline. */
export function MapTab({ brief }: { brief: Brief }) {
  const t = useT()
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<maplibregl.Map | null>(null)
  const me = useRef<maplibregl.Marker | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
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
      m.on('load', () => {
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
    return () => { gone = true; map.current?.remove(); map.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a.id])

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
      </div>
      <button className="btn primary sm mapFab" onClick={locate}><LocateFixed size={18} /> {t('myLocation')}</button>
    </div>
    {note && <div className="muted">{note}</div>}
    {error && <div className="err">{error}</div>}
  </>
}
