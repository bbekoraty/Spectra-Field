import { Building2, ClipboardCheck, SunMedium, Triangle, FileText, Grid3x3, Plane, Route as RouteIcon, Ruler, Scan, Sun } from 'lucide-react'
import { lazy, Suspense, type ReactNode } from 'react'
import { useT, type Key } from '../lib/i18n'
import { go, type Tool } from '../lib/route'
import { Top } from './Top'
import { FlightTab } from './FlightTab'
import { SunTool } from './tools/SunTool'
import { FrameTool } from './tools/FrameTool'
import { DocsTool } from './tools/DocsTool'
import { RoutesTool } from './tools/RoutesTool'
import { RoofRouteTool } from './tools/RoofRouteTool'
import { FacadeRouteTool } from './tools/FacadeRouteTool'
import { FlightCheckTool } from './tools/FlightCheckTool'
import { SlopeTool } from './tools/SlopeTool'

const MeasureTool = lazy(() => import('./tools/MeasureTool').then((m) => ({ default: m.MeasureTool })))

/** Tools that need nothing from SPECTRA: they open without signing in and work without signal. */
const TOOLS: Array<{ id: Tool; label: Key; icon: ReactNode }> = [
  { id: 'sun', label: 'toolSun', icon: <Sun size={20} /> },
  { id: 'measure', label: 'toolMeasure', icon: <Ruler size={20} /> },
  { id: 'frame', label: 'toolFrame', icon: <Scan size={20} /> },
  { id: 'flight', label: 'toolFlight', icon: <Plane size={20} /> },
  { id: 'routes', label: 'toolRoutes', icon: <RouteIcon size={20} /> },
  { id: 'docs', label: 'toolDocs', icon: <FileText size={20} /> },
  { id: 'roof', label: 'toolRoof', icon: <Grid3x3 size={20} /> },
  { id: 'solar', label: 'toolSolar', icon: <SunMedium size={20} /> },
  { id: 'facade', label: 'toolFacade', icon: <Building2 size={20} /> },
  { id: 'slope', label: 'toolSlope', icon: <Triangle size={20} /> },
  { id: 'check', label: 'toolCheck', icon: <ClipboardCheck size={20} /> },
]

export function ToolGrid() {
  const t = useT()
  return (
    <section className="toolGrid" aria-label={t('tools')}>
      {TOOLS.map((x) => (
        <button key={x.id} className="tool" onClick={() => go({ name: 'tool', tool: x.id })}>
          <span className="iconTile">{x.icon}</span><span>{t(x.label)}</span>
        </button>
      ))}
    </section>
  )
}

export function ToolScreen({ tool }: { tool: Tool }) {
  const t = useT()
  const meta = TOOLS.find((x) => x.id === tool)!
  return (
    <div className="screen">
      <Top canBack title={t(meta.label)} />
      <main className="main">
        {tool === 'sun' && <SunTool />}
        {tool === 'measure' && <Suspense fallback={<div className="map" />}><MeasureTool /></Suspense>}
        {tool === 'frame' && <FrameTool />}
        {tool === 'flight' && <FlightTab />}
        {tool === 'routes' && <RoutesTool />}
        {tool === 'docs' && <DocsTool />}
        {tool === 'roof' && <RoofRouteTool />}
        {tool === 'facade' && <FacadeRouteTool />}
        {tool === 'check' && <FlightCheckTool />}
        {tool === 'solar' && <RoofRouteTool solar />}
        {tool === 'slope' && <SlopeTool />}
      </main>
    </div>
  )
}
