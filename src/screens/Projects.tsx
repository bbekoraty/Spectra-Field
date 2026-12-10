import { ArrowUpRight, ChevronRight, FolderKanban, LogOut } from 'lucide-react'
import { useEffect, useState } from 'react'
import { listProjects, type Brief, type Project } from '../lib/data'
import { cached, readJson, useOutbox } from '../lib/store'
import { useLang, useT } from '../lib/i18n'
import { go } from '../lib/route'
import { signOut } from '../lib/auth'
import { Eyebrow, OfflineNote, Top, Words } from './Top'
import { Outline } from './Outline'

/** the asset opened last on this device, from what is kept for offline use (nothing is fetched for it) */
function lastAsset(): Brief | null {
  try { const id = localStorage.getItem('field:last'); return id ? readJson<Brief>(`brief:${id}`)?.data ?? null : null } catch { return null }
}
function savedCount(): number {
  try { return Object.keys(localStorage).filter((k) => k.startsWith('field:offline:')).length } catch { return 0 }
}

export function Projects({ email }: { email: string | null }) {
  const t = useT()
  const lang = useLang()
  const outbox = useOutbox()
  const [rows, setRows] = useState<Project[] | null>(null)
  const [at, setAt] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [last] = useState(lastAsset)
  const [saved] = useState(savedCount)
  useEffect(() => { cached('projects', listProjects).then((r) => { setRows(r.data); setAt(r.offline ? r.at : null) }, (e: Error) => setError(e.message)) }, [])
  return (
    <div className="screen">
      <Top lead={<Eyebrow>SPECTRA Field</Eyebrow>} right={<button className="rbtn" aria-label={t('signOut')} title={t('signOut')} onClick={() => void signOut()}><LogOut size={18} /></button>} />
      <main className="main">
        <OfflineNote at={at} />
        {error && <div className="banner err">{error}</div>}
        <div className="list2">
          <div className="pane stick">
            <div className="big">
              <h1><Words parts={lang === 'th' ? ['พร้อม', 'ออก', { em: 'หน้างาน' }] : ['Ready', 'for the', { em: 'field' }]} /></h1>
              <p>{email ? `${email} · ` : ''}{t('projectsSub')}</p>
            </div>
            {last && (
              <button className="nextCard" style={{ border: 0, padding: 0, textAlign: 'left', cursor: 'pointer' }} onClick={() => go({ name: 'asset', assetId: last.asset.id, tab: 'brief' })}>
                <div className="stage"><Outline geom={last.asset.footprint ?? last.asset.location ?? null} /></div>
                <div className="nextFoot">
                  <span className="grow">
                    <div className="muted">{lang === 'th' ? 'เปิดล่าสุด' : 'Last opened'}{last.asset.code ? <> · <span className="mono">{last.asset.code}</span></> : null}</div>
                    <div className="n">{last.asset.name}</div>
                  </span>
                  <span className="rbtn" style={{ background: 'var(--ink)', color: '#fff' }}><ArrowUpRight size={20} /></span>
                </div>
              </button>
            )}
            <div className="stats two">
              <div className="stat"><b>{saved}</b><span>{lang === 'th' ? 'asset ที่เก็บไว้ออฟไลน์' : 'Assets saved offline'}</span></div>
              <div className="stat"><b>{outbox.length}</b><span>{lang === 'th' ? 'รายการรอส่ง' : 'Waiting to send'}</span></div>
            </div>
          </div>
          <div className="pane">
            {!rows && !error && <div className="sk" style={{ height: 140 }} />}
            {rows && !rows.length && <div className="empty"><FolderKanban size={30} />{t('noProjects')}</div>}
            {rows && rows.length > 0 && (
              <div className="group">
                <div className="groupHead">{t('projects')} · <span className="mono">{rows.length}</span></div>
                {rows.map((p) => (
                  <button key={p.id} className="item" onClick={() => go({ name: 'assets', projectId: p.id })}>
                    <span className="codeCol">{p.code}</span>
                    <span className="grow"><div className="t">{p.name}</div></span>
                    <ChevronRight size={18} color="var(--text-3)" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  )
}
