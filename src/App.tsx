import { useEffect } from 'react'
import { useAuthState } from './lib/auth'
import { go, useRoute } from './lib/route'
import { Login } from './screens/Login'
import { Projects } from './screens/Projects'
import { Assets } from './screens/Assets'
import { AssetScreen } from './screens/Asset'
import { ToolScreen } from './screens/Tools'
import { TypingBar } from './screens/TypingBar'

/*
 * The tools (sun, measuring, frame size, flight setup, routes, documents) need nothing from SPECTRA and open without
 * signing in. Projects, assets and everything that is sent to SPECTRA ask for the account.
 */
export function App() {
  const { state, email, refresh } = useAuthState()
  const route = useRoute()
  const signedIn = state === 'signed_in'
  const needsAccount = route.name === 'assets' || route.name === 'asset' || route.name === 'login'
  useEffect(() => { if (signedIn && route.name === 'login') go({ name: 'projects' }, true) }, [signedIn, route.name])
  let screen
  if (route.name === 'tool') screen = <ToolScreen key={route.tool} tool={route.tool} />
  else if (route.name === 'projects') screen = <Projects email={email} auth={state} />
  else if (state === 'loading') screen = <div className="center">SPECTRA Field</div>
  else if (needsAccount && !signedIn) screen = <Login mfa={state === 'needs_mfa'} onDone={() => void refresh()} />
  else if (route.name === 'assets') screen = <Assets projectId={route.projectId} />
  else if (route.name === 'asset') screen = <AssetScreen key={route.assetId} assetId={route.assetId} tab={route.tab} />
  else screen = null
  return <div className="app">{screen}<TypingBar /></div>
}
