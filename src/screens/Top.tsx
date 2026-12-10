import { ArrowLeft, CloudUpload, WifiOff } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { sendOutbox } from '../lib/data'
import { setLang, useLang, useT } from '../lib/i18n'
import { useOnline, useOutbox } from '../lib/store'
import { back } from '../lib/route'

/** A headline whose words arrive one after another; a part given as { em } carries the spectral colour. */
export function Words({ parts }: { parts: Array<string | { em: string }> }) {
  return <>{parts.map((p, i) => (
    <span key={i}><span className={typeof p === 'string' ? 'w' : 'w em'} style={{ ['--i' as string]: i }}>{typeof p === 'string' ? p : p.em}</span>{' '}</span>
  ))}</>
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return <span className="eyebrow"><i />{children}</span>
}

export function Top({ title, sub, canBack, right, lead }: { title?: ReactNode; sub?: ReactNode; canBack?: boolean; right?: ReactNode; lead?: ReactNode }) {
  const t = useT()
  const lang = useLang()
  const online = useOnline()
  const outbox = useOutbox()
  const [busy, setBusy] = useState(false)
  const send = async () => { setBusy(true); try { await sendOutbox() } finally { setBusy(false) } }
  return (
    <header className="top">
      {canBack && <button className="rbtn" aria-label={t('back')} onClick={back}><ArrowLeft size={20} /></button>}
      <div className="titles">
        {lead}
        {sub && <div className="sub mono">{sub}</div>}
        {title && <h1>{title}</h1>}
      </div>
      {!online && <span className="pill warn" style={{ height: 44, padding: '0 14px' }}><WifiOff size={14} /> {t('offlineShort')}</span>}
      {outbox.length > 0 && (
        <button className="rbtn" disabled={busy || !online} onClick={() => void send()} aria-label={`${outbox.length} ${t('pending')} — ${t('sendNow')}`} title={t('sendNow')}>
          <CloudUpload size={19} /><span className="dot">{outbox.length}</span>
        </button>
      )}
      {right}
      <button className="rbtn" aria-label="ภาษา / Language" onClick={() => setLang(lang === 'th' ? 'en' : 'th')}>{lang === 'th' ? 'EN' : 'TH'}</button>
    </header>
  )
}

export function OfflineNote({ at }: { at: string | null }) {
  const t = useT()
  if (!at) return null
  return <div className="banner"><WifiOff size={16} />{t('offline')} · {t('savedAt')} {new Date(at).toLocaleString()}</div>
}

export const SEV_COLOR: Record<string, string> = {
  info: 'var(--sev-info)', low: 'var(--sev-low)', medium: 'var(--sev-medium)', high: 'var(--sev-high)', critical: 'var(--sev-critical)',
}
