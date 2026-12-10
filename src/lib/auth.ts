import { useEffect, useState } from 'react'
import { db } from './supabase'
import { configured } from './env'

export type AuthState = 'loading' | 'signed_out' | 'needs_mfa' | 'signed_in'

/** The person's session (kept on the device, so the app opens offline once signed in). */
export function useAuthState(): { state: AuthState; email: string | null; refresh(): Promise<void> } {
  const [state, setState] = useState<AuthState>(configured ? 'loading' : 'signed_out')
  const [email, setEmail] = useState<string | null>(null)
  const refresh = async () => {
    if (!configured) return
    const { data } = await db().auth.getSession()
    const s = data.session
    if (!s) { setState('signed_out'); setEmail(null); return }
    setEmail(s.user.email ?? null)
    try {
      const { data: aal } = await db().auth.mfa.getAuthenticatorAssuranceLevel()
      setState(aal?.nextLevel === 'aal2' && aal.currentLevel !== 'aal2' ? 'needs_mfa' : 'signed_in')
    } catch { setState('signed_in') }   // offline: the kept session stands
  }
  useEffect(() => {
    if (!configured) return
    void refresh()
    const { data } = db().auth.onAuthStateChange(() => { void refresh() })
    return () => data.subscription.unsubscribe()
  }, [])
  return { state, email, refresh }
}

export async function signIn(email: string, password: string, captchaToken?: string | null) {
  const { error } = await db().auth.signInWithPassword({ email: email.trim(), password, ...(captchaToken ? { options: { captchaToken } } : {}) })
  if (error) throw new Error(error.message)
}
export async function verifyMfa(code: string) {
  const { data, error } = await db().auth.mfa.listFactors()
  if (error) throw new Error(error.message)
  const f = data.totp.find((x) => x.status === 'verified')
  if (!f) throw new Error('No authenticator set up for this account')
  const { error: e2 } = await db().auth.mfa.challengeAndVerify({ factorId: f.id, code })
  if (e2) throw new Error(e2.message)
}
export const signOut = () => db().auth.signOut()
