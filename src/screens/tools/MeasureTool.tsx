import { LocateFixed, Trash2, Undo2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useT } from '../../lib/i18n'
import { areaM2, distanceM, fmtM, pathM, rai, type LonLat } from '../../lib/geo'
import { lastPosition } from '../../lib/position'
import { readJson, writeJson } from '../../lib/store'
import { offlineStyle, registerOffline } from '../../lib/tiles'

type Mode = 'distance' | 'area'
const shape = (pts: LonLat[], mode: Mode): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: [
    ...(mode === 'area' && pts.length >= 3 ? [{ type: 'Feature' as const, properties: {}, geometry: { type: 'Polygon' as const, coordinates: [[...pts, pts[0]!]] } }] : []),
    ...(pts.length >= 2 ? [{ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: mode === 'area' && pts.length >= 3 ? [...pts, pts[0]!] : pts } }] : []),
    ...pts.map((p, i) => ({ type: 'Feature' as const, properties: { n: i + 1 }, geometry: { type: 'Point' as const, coordinates: p } })),
  ],
})

/** Tap points on the map: the length of the line, or the area and perimeter of the shape they close. */
export function MeasureTool() {
  const t = useT()
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<maplibregl.Map | null>(null)
  const me = useRef<maplibregl.Marker | null>(null)
  const [mode, setMode] = useState<Mode>('distance')
  const [pts, setPts] = useState<LonLat[]>([])
  const [note, setNote] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let gone = false
    registerOffline()
    const plain = { version: 8 as const, sources: {}, layers: [{ id: 'bg', type: 'background' as const, paint: { 'background-color': '#e7e8e6' } }] }
    const view = readJson<{ c: LonLat; z: number }>('measure:view')?.data
    const here = lastPosition()
    offlineStyle().catch(() => { setNote(t('mapNeedsSignal')); return plain }).then((style) => {
      if (gone || !el.current) return
      const m = new maplibregl.Map({ container: el.current, style, attributionControl: false,
        center: view?.c ?? (here ? [here.lon, here.lat] : [100.5, 13.75]), zoom: view?.z ?? (here ? 16 : 5) })
      map.current = m
      m.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'top-right')
      m.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left')
      m.on('load', () => {
        m.addSource('m', { type: 'geojson', data: shape([], 'distance') })
        m.addLayer({ id: 'm-fill', type: 'fill', source: 'm', filter: ['==', '$type', 'Polygon'], paint: { 'fill-color': '#4f5bff', 'fill-opacity': 0.14 } })
        m.addLayer({ id: 'm-line', type: 'line', source: 'm', filter: ['==', '$type', 'LineString'], paint: { 'line-color': '#4f5bff', 'line-width': 2.5 } })
        m.addLayer({ id: 'm-pt', type: 'circle', source: 'm', filter: ['==', '$type', 'Point'], paint: { 'circle-radius': 6, 'circle-color': '#ffffff', 'circle-stroke-color': '#171918', 'circle-stroke-width': 2 } })
      })
      m.on('click', (e) => setPts((p) => [...p, [e.lngLat.lng, e.lngLat.lat]]))
      m.on('moveend', () => writeJson('measure:view', { c: [m.getCenter().lng, m.getCenter().lat], z: m.getZoom() }))
    })
    return () => { gone = true; map.current?.remove(); map.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const m = map.current
    const draw = () => (m?.getSource('m') as maplibregl.GeoJSONSource | undefined)?.setData(shape(pts, mode))
    if (m?.isStyleLoaded()) draw(); else m?.once('load', draw)
  }, [pts, mode])

  const locate = () => navigator.geolocation.getCurrentPosition((p) => {
    const m = map.current
    if (!m) return
    const ll: LonLat = [p.coords.longitude, p.coords.latitude]
    writeJson('pos', { lat: ll[1], lon: ll[0], acc: Math.round(p.coords.accuracy) })
    me.current ??= new maplibregl.Marker({ color: '#f2884b' })
    me.current.setLngLat(ll).addTo(m)
    m.easeTo({ center: ll, zoom: Math.max(m.getZoom(), 17) })
  }, (e) => setError(e.message), { enableHighAccuracy: true, timeout: 20000 })

  const line = pathM(pts)
  const area = areaM2(pts)
  const around = pts.length >= 3 ? line + distanceM(pts[pts.length - 1]!, pts[0]!) : 0
  return <>
    <div className="map tall">
      <div ref={el} style={{ position: 'absolute', inset: 0 }} />
      <div className="mapPanel">
        <div className="seg">
          <button aria-pressed={mode === 'distance'} onClick={() => setMode('distance')}>{t('distance')}</button>
          <button aria-pressed={mode === 'area'} onClick={() => setMode('area')}>{t('area')}</button>
        </div>
        {pts.length < (mode === 'area' ? 3 : 2) ? <span className="muted">{t('tapMap')}</span> : mode === 'distance' ? (
          <div className="bigNum"><b>{fmtM(line).split(' ')[0]}</b><span>{fmtM(line).split(' ')[1]} · {pts.length} {t('points')}</span></div>
        ) : <>
          <div className="bigNum"><b>{area >= 10000 ? (area / 10000).toFixed(2) : area.toFixed(0)}</b><span>{area >= 10000 ? 'ha' : 'm²'}</span></div>
          <div className="kv"><span>{t('raiUnit')}</span><b>{rai(area)}</b></div>
          <div className="kv"><span>{t('perimeter')}</span><b>{fmtM(around)}</b></div>
        </>}
        <div className="row">
          <button className="btn sm grow" disabled={!pts.length} onClick={() => setPts((p) => p.slice(0, -1))}><Undo2 size={17} /> {t('undo')}</button>
          <button className="btn sm grow" disabled={!pts.length} onClick={() => setPts([])}><Trash2 size={17} /> {t('clear')}</button>
        </div>
      </div>
      <button className="btn primary sm mapFab" onClick={locate}><LocateFixed size={18} /> {t('myLocation')}</button>
    </div>
    {note && <div className="muted">{note}</div>}
    {error && <div className="err">{error}</div>}
  </>
}
