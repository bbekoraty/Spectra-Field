import { FileText, MoreHorizontal, Plus, Trash2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useT } from '../../lib/i18n'
import { addDoc, docPage, docs, removeDoc, type DocItem } from '../../lib/library'
import { fmtDay } from '../../lib/geo'

const mb = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)

/** Papers to show at the gate — a flight permit, insurance, a letter of access — kept on the device under a name. */
export function DocsTool() {
  const t = useT()
  const items = docs.use()
  const [draft, setDraft] = useState<{ file: File; name: string } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<DocItem | null>(null)
  const [edit, setEdit] = useState<{ doc: DocItem; name: string; sure: boolean } | null>(null)

  const save = async () => {
    if (!draft) return
    setBusy(t('reading')); setError(null)
    try { await addDoc(draft.file, draft.name, (d, n) => setBusy(`${d} / ${n}`)); setDraft(null) }
    catch { setError(t('cantRead')) } finally { setBusy(null) }
  }
  return <>
    {!items.length && <div className="empty"><FileText size={28} />{t('noDocs')}<span className="muted">{t('docKinds')} · {t('onDeviceOnly')}</span></div>}
    {items.length > 0 && (
      <div className="group">
        {items.map((d) => (
          <div key={d.id} className="item split">
            <button className="itemMain" onClick={() => setOpen(d)}>
              <span className="iconTile"><FileText size={19} /></span>
              <span className="grow"><div className="t">{d.name}</div><div className="d">{d.pages} {t('pages')} · {mb(d.size)} · {fmtDay(d.addedAt)}</div></span>
            </button>
            <button className="help" aria-label={t('rename')} onClick={() => setEdit({ doc: d, name: d.name, sure: false })}><MoreHorizontal size={20} /></button>
          </div>
        ))}
      </div>
    )}
    <label className="btn primary fab"><Plus size={18} /> {t('addDoc')}
      <input type="file" accept="application/pdf,image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) setDraft({ file: f, name: f.name.replace(/\.[^.]+$/, '') }); e.target.value = '' }} /></label>

    {draft && <>
      <div className="scrim" onClick={() => !busy && setDraft(null)} />
      <section className="sheet" role="dialog" aria-label={t('addDoc')}>
        <span className="grabber" />
        <div className="row"><h2 className="grow">{t('addDoc')}</h2><button className="rbtn" aria-label={t('cancel')} disabled={Boolean(busy)} onClick={() => setDraft(null)}><X size={18} /></button></div>
        <label className="field"><span>{t('name')}</span><input className="input" maxLength={80} enterKeyHint="done" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
        <div className="muted">{t('file')}: {draft.file.name} · {mb(draft.file.size)}</div>
        {error && <div className="err">{error}</div>}
        <button className="btn primary block" disabled={Boolean(busy) || !draft.name.trim()} onClick={() => void save()}>{busy ?? t('save')}</button>
      </section>
    </>}

    {edit && <>
      <div className="scrim" onClick={() => setEdit(null)} />
      <section className="sheet" role="dialog" aria-label={t('rename')}>
        <span className="grabber" />
        <div className="row"><h2 className="grow">{t('rename')}</h2><button className="rbtn" aria-label={t('cancel')} onClick={() => setEdit(null)}><X size={18} /></button></div>
        <label className="field"><span>{t('name')}</span><input className="input" maxLength={80} enterKeyHint="done" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></label>
        <button className="btn primary block" disabled={!edit.name.trim()} onClick={() => { docs.patch(edit.doc.id, { name: edit.name.trim() }); setEdit(null) }}>{t('save')}</button>
        <button className={`btn block${edit.sure ? ' danger' : ''}`} onClick={() => { if (!edit.sure) setEdit({ ...edit, sure: true }); else { void removeDoc(edit.doc); setEdit(null) } }}><Trash2 size={17} /> {edit.sure ? t('removeSure') : t('remove')}</button>
      </section>
    </>}

    {open && <Viewer doc={open} onClose={() => setOpen(null)} />}
  </>
}

function Viewer({ doc, onClose }: { doc: DocItem; onClose(): void }) {
  const t = useT()
  const [urls, setUrls] = useState<string[]>([])
  const [zoom, setZoom] = useState(false)
  useEffect(() => {
    let made: string[] = [], gone = false
    void Promise.all(Array.from({ length: doc.pages }, (_, i) => docPage(doc.id, i))).then((blobs) => {
      made = blobs.filter((b): b is Blob => Boolean(b)).map((b) => URL.createObjectURL(b))
      if (!gone) setUrls(made)
    })
    return () => { gone = true; made.forEach((u) => URL.revokeObjectURL(u)) }
  }, [doc])
  return (
    <div className="viewer" role="dialog" aria-label={doc.name}>
      <header className="viewerTop">
        <span className="grow t">{doc.name}</span>
        <button className="rbtn" aria-label={t('back')} onClick={onClose}><X size={20} /></button>
      </header>
      <div className={`viewerPages${zoom ? ' zoom' : ''}`} onClick={() => setZoom(!zoom)}>
        {urls.map((u, i) => <img key={u} src={u} alt={`${doc.name} ${i + 1}`} />)}
      </div>
    </div>
  )
}
