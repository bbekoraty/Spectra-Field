import { ChevronRight, CloudDownload } from 'lucide-react'
import { useEffect, useState } from 'react'
import { listAssets, type Asset, type Project } from '../lib/data'
import { cached, readJson } from '../lib/store'
import { useT } from '../lib/i18n'
import { go } from '../lib/route'
import { OfflineNote, Top } from './Top'
import { AssetIcon } from './assetIcon'

export function Assets({ projectId }: { projectId: string }) {
  const t = useT()
  const project = readJson<Project[]>('projects')?.data.find((p) => p.id === projectId)
  const [rows, setRows] = useState<Asset[] | null>(null)
  const [at, setAt] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [q, setQ] = useState('')
  useEffect(() => { cached(`assets:${projectId}`, () => listAssets(projectId)).then((r) => { setRows(r.data); setAt(r.offline ? r.at : null) }, (e: Error) => setError(e.message)) }, [projectId])
  const shown = (rows ?? []).filter((a) => !q || `${a.code ?? ''} ${a.name} ${a.address ?? ''}`.toLowerCase().includes(q.toLowerCase()))
  return (
    <div className="screen">
      <Top canBack title={project?.name ?? t('assets')} sub={project?.code} />
      <main className="main">
        <p className="muted" style={{ margin: 0 }}>{t('assetsSub')}</p>
        {rows && rows.length > 6 && <input className="input" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />}
        <OfflineNote at={at} />
        {error && <div className="banner err">{error}</div>}
        {!rows && !error && <div className="sk" style={{ height: 160 }} />}
        {rows && !rows.length && <div className="empty">{t('noAssets')}</div>}
        {shown.length > 0 && (
          <div className="group">
            {shown.map((a) => {
              const saved = Boolean(readJson(`offline:${a.id}`))
              return (
                <button key={a.id} className="item" onClick={() => go({ name: 'asset', assetId: a.id, tab: 'brief' })}>
                  <span className="iconTile"><AssetIcon type={a.type} size={19} /></span>
                  <span className="grow">
                    <div className="t">{a.name}</div>
                    <div className="d">{a.address ?? '—'}</div>
                    <div className="tags">
                      {a.code && <span className="code">{a.code}</span>}
                      {a.highPriority > 0 && <span className="pill danger">{a.highPriority} {t('highPriority')}</span>}
                      {a.openFindings > 0 && <span className="pill">{a.openFindings} {t('findings')}</span>}
                      {saved && <span className="pill ok"><CloudDownload size={12} /> {t('savedOffline')}</span>}
                    </div>
                  </span>
                  <ChevronRight size={18} color="var(--text-3)" />
                </button>
              )
            })}
          </div>
        )}
      </main>
    </div>
  )
}
