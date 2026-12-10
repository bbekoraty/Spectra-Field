import { ArrowLeft } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { go } from '../lib/route'
import { configured } from '../lib/env'
import { signIn, signOut, verifyMfa } from '../lib/auth'
import { useT, setLang, useLang } from '../lib/i18n'
import { Eyebrow, Words } from './Top'
import { useCaptcha } from '../lib/captcha'

export function Login({ mfa, onDone }: { mfa: boolean; onDone(): void }) {
  const t = useT()
  const lang = useLang()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const captcha = useCaptcha()
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setError(null)
    try { if (mfa) await verifyMfa(code); else await signIn(email, password, captcha.token); onDone() } catch (x) { setError(x instanceof Error ? x.message : String(x)); captcha.reset() } finally { setBusy(false) }
  }
  return (
    <form className="login" onSubmit={(e) => void submit(e)}>
      <div className="loginSide">
      <div className="row"><button type="button" className="rbtn" aria-label={t('back')} onClick={() => go({ name: 'projects' })}><ArrowLeft size={20} /></button><Eyebrow>SPECTRA</Eyebrow><span className="grow" /><button type="button" className="rbtn" onClick={() => setLang(lang === 'th' ? 'en' : 'th')}>{lang === 'th' ? 'EN' : 'TH'}</button></div>
      <h1><Words parts={['SPECTRA', { em: 'Field' }]} /></h1>
      <p className="lead">{t('appSub')}</p>
      </div>
      <div className="loginForm">
      {!configured && <div className="banner err">{t('notConfigured')}</div>}
      {mfa ? <>
        <h2 style={{ margin: 0, fontWeight: 500 }}>{t('mfaTitle')}</h2>
        <label className="field"><span>{t('mfaCode')}</span>
          <input className="input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></label>
        <button className="btn primary block" disabled={busy || code.length !== 6}>{t('verify')}</button>
        <button type="button" className="btn ghost block" onClick={() => void signOut()}>{t('signOut')}</button>
      </> : <>
        <label className="field"><span>{t('email')}</span>
          <input className="input" type="email" inputMode="email" enterKeyHint="next" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="field"><span>{t('password')}</span>
          <input className="input" type="password" enterKeyHint="go" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {captcha.element}
        {captcha.failed && <div className="err">{t('captchaFailed')}</div>}
        <button className="btn primary block" disabled={busy || !configured || !email || !password || !captcha.ready}>{busy ? t('signingIn') : t('signIn')}</button>
      </>}
      {error && <div className="err">{error}</div>}
      </div>
    </form>
  )
}
