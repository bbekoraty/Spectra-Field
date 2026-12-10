/*
 * What the app keeps on the device: the last answers it got (so a site opens without signal) and the outbox of notes
 * and checklists made offline. JSON in localStorage; photos (Blobs) in IndexedDB.
 */
import { del, get, set } from 'idb-keyval'
import { useSyncExternalStore } from 'react'

const NS = 'field:'
export function readJson<T>(key: string): { at: string; data: T } | null {
  try { const s = localStorage.getItem(NS + key); return s ? JSON.parse(s) : null } catch { return null }
}
export function writeJson(key: string, data: unknown) {
  try { localStorage.setItem(NS + key, JSON.stringify({ at: new Date().toISOString(), data })) } catch { /* full: the cache is best effort */ }
}

/** Ask the server; when that fails (no signal) answer with what was kept, saying so. */
export async function cached<T>(key: string, load: () => Promise<T>): Promise<{ data: T; at: string | null; offline: boolean }> {
  try {
    const data = await load()
    writeJson(key, data)
    return { data, at: null, offline: false }
  } catch (e) {
    const kept = readJson<T>(key)
    if (kept) return { data: kept.data, at: kept.at, offline: true }
    throw e
  }
}

// ---- outbox ------------------------------------------------------------------------------------------------------
export interface OutNote {
  kind: 'note'; id: string; projectId: string; buildingId: string | null; body: string
  lat: number | null; lon: number | null; accuracyM: number | null; takenAt: string
  photos: Array<{ name: string; type: string }>   // blobs in IndexedDB under photo:<id>/<name>
  error?: string
}
export interface ChecklistItem { key: string; label: string; done: boolean }
export interface OutChecklist {
  kind: 'checklist'; id: string; projectId: string; buildingId: string | null; type: 'preflight' | 'postflight'
  items: ChecklistItem[]; notes: string; completedAt: string; error?: string
}
export type MarkKind = 'takeoff' | 'hazard' | 'nofly' | 'access' | 'other'
export interface OutMark { kind: 'mark'; id: string; projectId: string; buildingId: string | null; type: MarkKind; label: string; lat: number; lon: number; error?: string }
export type OutItem = OutNote | OutChecklist | OutMark

const OUT = 'outbox'
let outbox: OutItem[] = readJson<OutItem[]>(OUT)?.data ?? []
const subs = new Set<() => void>()
const emit = () => { writeJson(OUT, outbox); subs.forEach((f) => f()) }
export function useOutbox(): OutItem[] { return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => outbox) }
export function outboxNow() { return outbox }
export async function enqueue(item: OutItem, photos: Blob[] = []) {
  if (item.kind === 'note') for (let i = 0; i < photos.length; i++) await set(`photo:${item.id}/${item.photos[i]!.name}`, photos[i])
  outbox = [...outbox, item]
  emit()
}
export function markError(id: string, error: string) { outbox = outbox.map((o) => (o.id === id ? { ...o, error } : o)); emit() }
export async function dequeue(id: string) {
  const it = outbox.find((o) => o.id === id)
  if (it?.kind === 'note') for (const p of it.photos) await del(`photo:${it.id}/${p.name}`)
  outbox = outbox.filter((o) => o.id !== id)
  emit()
}
export const photoBlob = (noteId: string, name: string) => get<Blob>(`photo:${noteId}/${name}`)

// ---- online state ------------------------------------------------------------------------------------------------
const onSubs = new Set<() => void>()
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => onSubs.forEach((f) => f()))
  window.addEventListener('offline', () => onSubs.forEach((f) => f()))
}
export function useOnline(): boolean { return useSyncExternalStore((f) => { onSubs.add(f); return () => { onSubs.delete(f) } }, () => navigator.onLine) }

export const uuid = () => crypto.randomUUID()
export const deviceName = () => `SPECTRA Field · ${navigator.userAgent.match(/Android [\d.]+; ([^;)]+)/)?.[1] ?? navigator.platform ?? 'web'}`.slice(0, 120)
