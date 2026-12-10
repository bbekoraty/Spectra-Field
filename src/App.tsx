import { useAuthState } from './lib/auth'
import { useRoute } from './lib/route'
import { Login } from './screens/Login'
import { Projects } from './screens/Projects'
import { Assets } from './screens/Assets'
import { AssetScreen } from './screens/Asset'

export function App() {
  const { state, email, refresh } = useAuthState()
  const route = useRoute()
  if (state === 'loading') return <div className="center">SPECTRA Field</div>
  if (state !== 'signed_in') return <div className="app"><Login mfa={state === 'needs_mfa'} onDone={() => void refresh()} /></div>
  return (
    <div className="app">
      {route.name === 'projects' && <Projects email={email} />}
      {route.name === 'assets' && <Assets projectId={route.projectId} />}
      {route.name === 'asset' && <AssetScreen key={route.assetId} assetId={route.assetId} tab={route.tab} />}
    </div>
  )
}
