import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { env } from './env'

/**
 * Cloudflare Turnstile on the sign-in form (same site key as the SPECTRA web app; the app's hostname,
 * field.spectra-inspec.com from capacitor.config.ts, must be in the widget's hostnames). Supabase Auth checks the token when its CAPTCHA
 * protection is on (Authentication → Attack Protection); without VITE_TURNSTILE_SITE_KEY nothing is shown and no
 * token is sent, as before. A token works once: reset() after every attempt, successful or not.
 */
const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

interface TurnstileApi {
  render(el: HTMLElement, options: Record<string, unknown>): string
  reset(id?: string): void
  remove(id: string): void
}
declare global { interface Window { turnstile?: TurnstileApi } }

let loading: Promise<void> | null = null
function loadTurnstile(): Promise<void> {
  if (window.turnstile) return Promise.resolve()
  loading ??= new Promise<void>((resolve, reject) => {
    const el = document.createElement('script')
    el.src = SCRIPT
    el.async = true
    el.onload = () => resolve()
    el.onerror = () => { loading = null; reject(new Error('Turnstile did not load')) }
    document.head.appendChild(el)
  })
  return loading
}

export interface Captcha {
  /** a check is configured for this build */
  required: boolean
  /** the token to send with the request (null until the check has passed) */
  token: string | null
  /** the form may be sent: no check configured, or the check has passed */
  ready: boolean
  /** the check could not load or run (blocked script, no connection) */
  failed: boolean
  reset(): void
  /** the widget, placed above the submit button; null when no check is configured */
  element: ReactNode
}

export function useCaptcha(): Captcha {
  const siteKey = env.turnstileSiteKey
  const box = useRef<HTMLDivElement>(null)
  const widget = useRef<string | null>(null)
  const [token, setToken] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!siteKey || !box.current) return
    let gone = false
    loadTurnstile().then(() => {
      if (gone || !box.current || !window.turnstile) return
      widget.current = window.turnstile.render(box.current, {
        sitekey: siteKey,
        size: 'flexible',
        theme: 'light',
        callback: (t: string) => { setToken(t); setFailed(false) },
        'expired-callback': () => setToken(null),
        'error-callback': () => { setToken(null); setFailed(true) },
      })
    }).catch(() => { if (!gone) setFailed(true) })
    return () => {
      gone = true
      if (widget.current && window.turnstile) window.turnstile.remove(widget.current)
      widget.current = null
    }
  }, [siteKey])

  const reset = useCallback(() => {
    setToken(null)
    if (widget.current && window.turnstile) window.turnstile.reset(widget.current)
  }, [])

  return {
    required: Boolean(siteKey),
    token,
    ready: !siteKey || Boolean(token),
    failed,
    reset,
    element: siteKey ? <div ref={box} style={{ minHeight: 65, borderRadius: 16, overflow: 'hidden' }} /> : null,
  }
}

