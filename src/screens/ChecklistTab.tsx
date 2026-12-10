import { Check, ClipboardCheck } from 'lucide-react'
import { useState } from 'react'
import type { Brief } from '../lib/data'
import { sendOutbox } from '../lib/data'
import { checklistItems } from '../lib/checklists'
import { useLang, useT } from '../lib/i18n'
import { enqueue, uuid, type ChecklistItem } from '../lib/store'
import { fmtDate } from '../lib/geo'

export function ChecklistTab({ brief, onSaved }: { brief: Brief; onSaved(): void }) {
  const t = useT()
  const lang = useLang()
  const [kind, setKind] = useState<'preflight' | 'postflight'>('preflight')
  const [items, setItems] = useState<ChecklistItem[]>(() => checklistItems('preflight', lang))
  const [notes, setNotes] = useState('')
  const [saved, setSaved] = useState(false)
  const pick = (k: typeof kind) => { setKind(k); setItems(checklistItems(k, lang)); setNotes(''); setSaved(false) }
  const done = items.filter((i) => i.done).length
  const save = async () => {
    await enqueue({ kind: 'checklist', id: uuid(), projectId: brief.asset.projectId, buildingId: brief.asset.id, type: kind, items, notes, completedAt: new Date().toISOString() })
    setSaved(true)
    setItems(checklistItems(kind, lang)); setNotes('')
    void sendOutbox().then((n) => { if (n) onSaved() })
  }
  return (
    <div className="cols rev">
      <div className="pane stick">
        <div className="seg">
          <button aria-pressed={kind === 'preflight'} onClick={() => pick('preflight')}>{t('preflight')}</button>
          <button aria-pressed={kind === 'postflight'} onClick={() => pick('postflight')}>{t('postflight')}</button>
        </div>
        <section className="card">
          <div className="row">
            <div className="bigNum xl grow"><b>{done}</b><span>/ {items.length} {t('progress')}</span></div>
            {saved && <span className="pill ink"><Check size={13} /> {t('checklistSaved')}</span>}
          </div>
          <div className="bar"><i style={{ width: `${(done / items.length) * 100}%` }} /></div>
        </section>
        <button className="btn primary block onlyRemote" disabled={!done || !brief.canWrite} onClick={() => void save()}><ClipboardCheck size={18} /> {t('finish')}</button>
      </div>
      <div className="pane">
        <div className="group checks grid">
          {items.map((it, i) => (
            <label key={it.key} className={`check${it.done ? ' done' : ''}`}>
              <input type="checkbox" checked={it.done} onChange={() => { setSaved(false); setItems(items.map((x, j) => (j === i ? { ...x, done: !x.done } : x))) }} />
              <span>{it.label}</span>
            </label>
          ))}
        </div>
        <label className="field"><span>{t('checklistNote')}</span>
          <textarea className="input" style={{ minHeight: 70 }} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        {!brief.canWrite && <div className="banner">{t('readOnly')}</div>}
        <button className="btn primary block onlyStack" disabled={!done || !brief.canWrite} onClick={() => void save()}><ClipboardCheck size={18} /> {t('finish')}</button>
        {brief.checklists.length > 0 && (
          <section className="group">
            <div className="groupHead">{t('lastChecklists')}</div>
            {brief.checklists.map((c) => (
              <div key={c.id} className="finding"><span className="code">{c.done}/{c.total}</span>
                <span className="grow">{c.kind === 'preflight' ? t('preflight') : t('postflight')}</span><span className="muted">{fmtDate(c.completedAt)}</span></div>
            ))}
          </section>
        )}
      </div>
    </div>
  )
}
