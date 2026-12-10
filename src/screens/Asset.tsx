import { ClipboardCheck, FileText, Map as MapIcon, NotebookPen, Plane } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from 'react'
import { loadBrief, sendOutbox, type Brief } from '../lib/data'
import { cached, useOnline } from '../lib/store'
import { useT } from '../lib/i18n'
import { go, type Tab } from '../lib/route'
import { OfflineNote, Top } from './Top'
import { BriefTab } from './BriefTab'
import { ChecklistTab } from './ChecklistTab'
import { NotesTab } from './NotesTab'
import { FlightTab } from './FlightTab'

const MapTab = lazy(() => import('./MapTab').then((m) => ({ default: m.MapTab })))

/** a guess at the job, to open the flight guide on the right card: solar → thermal, everything else → roof map */
const jobFor = (b: Brief) => (b.asset.type === 'solar_farm' ? 'thermal' : 'roof')

export function AssetScreen({ assetId, tab }: { assetId: string; tab: Tab }) {
  const t = useT()
  const online = useOnline()
  const [brief, setBrief] = useState<Brief | null>(null)
  const [at, setAt] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const reload = useCallback(() => {
    cached(`brief:${assetId}`, () => loadBrief(assetId)).then((r) => { setBrief(r.data); setAt(r.offline ? r.at : null); setError(null) }, (e: Error) => setError(e.message))
  }, [assetId])
  useEffect(() => { reload() }, [reload])
  useEffect(() => { if (online) void sendOutbox().then((n) => { if (n) reload() }) }, [online, reload])
  useEffect(() => { window.scrollTo({ top: 0 }) }, [tab])
  useEffect(() => { if (brief) try { localStorage.setItem('field:last', assetId) } catch { /* private mode */ } }, [brief, assetId])
  const a = brief?.asset
  const tabs: Array<{ id: Tab; label: string; icon: ReactNode }> = [
    { id: 'brief', label: t('brief'), icon: <FileText size={20} /> },
    { id: 'flight', label: t('flight'), icon: <Plane size={20} /> },
    { id: 'checklist', label: t('checklist'), icon: <ClipboardCheck size={20} /> },
    { id: 'notes', label: t('notes'), icon: <NotebookPen size={20} /> },
    { id: 'map', label: t('map'), icon: <MapIcon size={20} /> },
  ]
  return (
    <div className="screen hasNav">
      <Top canBack title={a?.name ?? '…'} sub={[a?.code, brief?.site?.name].filter(Boolean).join(' · ') || undefined} />
      <main className="main withNav">
        <OfflineNote at={at} />
        {error && <div className="banner err">{error}</div>}
        {!brief && !error && <div className="sk" style={{ height: 250 }} />}
        {brief && tab === 'brief' && <BriefTab brief={brief} />}
        {brief && tab === 'flight' && <FlightTab suggested={jobFor(brief)} />}
        {brief && tab === 'checklist' && <ChecklistTab brief={brief} onSaved={reload} />}
        {brief && tab === 'notes' && <NotesTab brief={brief} onSaved={reload} />}
        {brief && tab === 'map' && <Suspense fallback={<div className="map" />}><MapTab brief={brief} onSaved={reload} /></Suspense>}
      </main>
      <nav className="nav">
        <i className="mark" />
        {tabs.map((x) => (
          <button key={x.id} aria-current={tab === x.id ? 'page' : undefined} onClick={() => go({ name: 'asset', assetId, tab: x.id }, true)}>
            <span className="ico">{x.icon}</span>{x.label}
          </button>
        ))}
      </nav>
    </div>
  )
}
