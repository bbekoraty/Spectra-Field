import { Camera, Crosshair, MapPin, NotebookPen, Plus, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { photoUrls, sendOutbox, type Brief } from '../lib/data'
import { useT } from '../lib/i18n'
import { enqueue, useOnline, useOutbox, uuid, type OutNote } from '../lib/store'
import { fmtDate } from '../lib/geo'

interface Pos { lat: number; lon: number; acc: number | null }

/** A photo made smaller for sending (longest side 2048 px, JPEG): enough to see, light on mobile data. */
async function shrink(file: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file)
    const k = Math.min(1, 2048 / Math.max(bmp.width, bmp.height))
    const c = document.createElement('canvas')
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k)
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
    bmp.close()
    return await new Promise<Blob>((ok, bad) => c.toBlob((b) => (b ? ok(b) : bad(new Error('photo'))), 'image/jpeg', 0.85))
  } catch { return file }
}

export function NotesTab({ brief, onSaved }: { brief: Brief; onSaved(): void }) {
  const t = useT()
  const online = useOnline()
  const outbox = useOutbox()
  const [body, setBody] = useState('')
  const [photos, setPhotos] = useState<Blob[]>([])
  const [pos, setPos] = useState<Pos | null>(null)
  const [locating, setLocating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const previews = useMemo(() => photos.map((p) => URL.createObjectURL(p)), [photos])
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews])

  const locate = () => {
    setLocating(true); setError(null)
    navigator.geolocation.getCurrentPosition(
      (p) => { setPos({ lat: p.coords.latitude, lon: p.coords.longitude, acc: Number.isFinite(p.coords.accuracy) ? Math.round(p.coords.accuracy) : null }); setLocating(false) },
      (e) => { setError(e.message); setLocating(false) },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 10000 },
    )
  }
  const add = async (files: FileList | null) => {
    if (!files) return
    const shrunk = await Promise.all([...files].slice(0, 12 - photos.length).map(shrink))
    setPhotos((p) => [...p, ...shrunk])
  }
  const save = async () => {
    const note: OutNote = {
      kind: 'note', id: uuid(), projectId: brief.asset.projectId, buildingId: brief.asset.id, body: body.trim(),
      lat: pos?.lat ?? null, lon: pos?.lon ?? null, accuracyM: pos?.acc ?? null, takenAt: new Date().toISOString(),
      photos: photos.map((_, i) => ({ name: `${i + 1}.jpg`, type: 'image/jpeg' })),
    }
    await enqueue(note, photos)
    setBody(''); setPhotos([]); setPos(null); setOpen(false)
    void sendOutbox().then((n) => { if (n) onSaved() })
  }

  const waiting = outbox.filter((o): o is OutNote => o.kind === 'note' && o.buildingId === brief.asset.id)
  return <>
    <div className="list2">
    {waiting.map((n) => (
      <section key={n.id} className="note">
        <div className="noteMeta"><span className="pill warn">{t('pending')}</span><span className="grow mono">{fmtDate(n.takenAt)}</span>{n.photos.length > 0 && <span className="pill"><Camera size={12} /> {n.photos.length}</span>}</div>
        {n.body && <div style={{ whiteSpace: 'pre-wrap' }}>{n.body}</div>}
        {n.error && <div className="err">{n.error}</div>}
      </section>
    ))}
    <ServerNotes notes={brief.notes} online={online} />
    </div>
    {!brief.notes.length && !waiting.length && <div className="empty"><NotebookPen size={28} />{t('noNotes')}</div>}
    {brief.canWrite ? <button className="btn primary fab" onClick={() => setOpen(true)}><Plus size={18} /> {t('newNote')}</button> : <div className="banner">{t('readOnly')}</div>}

    {open && <>
      <div className="scrim" onClick={() => setOpen(false)} />
      <section className="sheet" role="dialog" aria-label={t('newNote')}>
        <span className="grabber" />
        <div className="row"><h2 className="grow">{t('newNote')}</h2><button className="rbtn" aria-label={t('back')} onClick={() => setOpen(false)}><X size={18} /></button></div>
        <textarea className="input" maxLength={4000} autoFocus placeholder={t('notePlaceholder')} value={body} onChange={(e) => setBody(e.target.value)} />
        <div className="photos">
          {previews.map((u, i) => (
            <span key={u} className="thumb"><img src={u} alt="" />
              <button aria-label="Remove" onClick={() => setPhotos(photos.filter((_, j) => j !== i))}><X size={14} /></button></span>
          ))}
          {photos.length < 12 && (
            <label className="addPhoto"><Camera size={20} />{t('addPhoto').split(' / ')[0]}
              <input type="file" accept="image/*" capture="environment" multiple hidden onChange={(e) => { void add(e.target.files); e.target.value = '' }} /></label>
          )}
        </div>
        <button className="posRow" disabled={locating} onClick={locate}>
          <Crosshair size={18} />
          <span className="grow">
            <div className="muted" style={{ fontSize: 12 }}>{t('position')}</div>
            <div className={pos ? 'mono' : undefined} style={{ fontSize: 14 }}>{locating ? t('locating') : pos ? `${pos.lat.toFixed(6)}, ${pos.lon.toFixed(6)}${pos.acc != null ? ` ±${pos.acc} m` : ''}` : t('getPosition')}</div>
          </span>
          {pos && <MapPin size={16} />}
        </button>
        {error && <div className="err">{error}</div>}
        <button className="btn primary block" disabled={!body.trim() && !photos.length} onClick={() => void save()}>{t('saveNote')}</button>
      </section>
    </>}
  </>
}

function ServerNotes({ notes, online }: { notes: Brief['notes']; online: boolean }) {
  const [urls, setUrls] = useState<Record<string, string>>({})
  useEffect(() => { if (online) void photoUrls(notes.flatMap((n) => n.photos)).then(setUrls) }, [notes, online])
  return <>{notes.map((n) => (
    <section key={n.id} className="note">
      <div className="noteMeta"><span className="grow mono">{fmtDate(n.takenAt)}</span>{n.lat != null && <span className="pill mono"><MapPin size={12} /> {n.lat.toFixed(5)}, {n.lon!.toFixed(5)}</span>}</div>
      {n.body && <div style={{ whiteSpace: 'pre-wrap' }}>{n.body}</div>}
      {n.photos.length > 0 && (
        <div className="photos">{n.photos.map((p) => (urls[p] ? <a key={p} href={urls[p]} target="_blank" rel="noreferrer"><img src={urls[p]} alt="" /></a> : <span key={p} className="ph" />))}</div>
      )}
    </section>
  ))}</>
}
