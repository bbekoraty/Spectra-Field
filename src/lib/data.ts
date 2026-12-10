/** Reads from SPECTRA (RLS decides what this person sees) and sending the outbox. */
import { db, must } from './supabase'
import { dequeue, markError, outboxNow, photoBlob, deviceName, type MarkKind, type OutItem } from './store'

type Row = Record<string, unknown>
const s = (v: unknown) => (v == null || v === '' ? null : String(v))
const n = (v: unknown) => (v == null ? null : Number(v))

export interface Project { id: string; code: string; name: string; status: string }
export interface Asset {
  id: string; projectId: string; siteId: string | null; code: string | null; name: string; type: string | null
  address: string | null; access: string | null; contact: string | null
  location: { type: 'Point'; coordinates: [number, number] } | null
  footprint: GeoJSON.Geometry | null
  lastInspectionAt: string | null; inspections: number; openFindings: number; highPriority: number
}
export interface Site { id: string; name: string; address: string | null; lon: number | null; lat: number | null }
export interface Finding { id: string; code: string | null; title: string | null; type: string | null; severity: string; status: string; lastSeenAt: string | null }
export interface Note { id: string; body: string; lat: number | null; lon: number | null; photos: string[]; takenAt: string; byMe: boolean }
export interface ChecklistRow { id: string; kind: 'preflight' | 'postflight'; done: number; total: number; completedAt: string }
export interface Mark { id: string; kind: MarkKind; label: string; lat: number; lon: number; byMe: boolean }
export interface Brief { asset: Asset; site: Site | null; findings: Finding[]; notes: Note[]; checklists: ChecklistRow[]; marks?: Mark[]; canWrite: boolean }

export async function listProjects(): Promise<Project[]> {
  const rows = must(await db().from('projects').select('id, code, name, status').neq('status', 'archived').order('code')) as Row[]
  return rows.map((r) => ({ id: String(r.id), code: String(r.code ?? ''), name: String(r.name ?? ''), status: String(r.status ?? '') }))
}

const ASSET_COLS = 'id, project_id, site_id, code, name, asset_type, address, access_notes, contact, location, footprint, last_inspection_at, inspection_count, open_defect_count, high_priority_count'
const toAsset = (r: Row): Asset => ({
  id: String(r.id), projectId: String(r.project_id), siteId: s(r.site_id), code: s(r.code), name: String(r.name ?? ''), type: s(r.asset_type),
  address: s(r.address), access: s(r.access_notes), contact: s(r.contact),
  location: (r.location as Asset['location']) ?? null, footprint: (r.footprint as GeoJSON.Geometry) ?? null,
  lastInspectionAt: s(r.last_inspection_at), inspections: Number(r.inspection_count ?? 0), openFindings: Number(r.open_defect_count ?? 0),
  highPriority: Number(r.high_priority_count ?? 0),
})
export async function listAssets(projectId: string): Promise<Asset[]> {
  const rows = must(await db().from('v_buildings').select(ASSET_COLS).eq('project_id', projectId).order('code')) as Row[]
  return rows.map(toAsset)
}

const OPEN = ['open', 'monitoring', 'action_scheduled']
const SEV_RANK: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3, info: 4 }

export async function loadBrief(assetId: string): Promise<Brief> {
  const a = must(await db().from('v_buildings').select(ASSET_COLS).eq('id', assetId).single()) as Row
  const asset = toAsset(a)
  const [site, findings, notes, checks, access, marks] = await Promise.all([
    asset.siteId ? db().from('v_sites').select('id, name, address, lon, lat').eq('id', asset.siteId).maybeSingle() : Promise.resolve({ data: null, error: null }),
    db().from('v_defects').select('id, code, title, defect_type, current_severity, status, last_seen_at').eq('building_id', assetId).in('status', OPEN).limit(200),
    db().from('field_notes').select('id, body, lat, lon, photos, taken_at, created_by').eq('building_id', assetId).order('taken_at', { ascending: false }).limit(50),
    db().from('field_checklists').select('id, kind, items, completed_at').eq('building_id', assetId).order('completed_at', { ascending: false }).limit(10),
    db().rpc('my_project_access', { p_project: asset.projectId }),
    db().from('field_marks').select('id, kind, label, lat, lon, created_by').eq('building_id', assetId).limit(300),
  ])
  const me = (await db().auth.getSession()).data.session?.user.id
  const sr = must(site) as Row | null
  return {
    asset,
    site: sr ? { id: String(sr.id), name: String(sr.name ?? ''), address: s(sr.address), lon: n(sr.lon), lat: n(sr.lat) } : null,
    findings: ((must(findings) as Row[]) ?? []).map((r) => ({
      id: String(r.id), code: s(r.code), title: s(r.title), type: s(r.defect_type), severity: String(r.current_severity ?? 'info'), status: String(r.status), lastSeenAt: s(r.last_seen_at),
    })).sort((x, y) => (SEV_RANK[x.severity] ?? 9) - (SEV_RANK[y.severity] ?? 9)),
    notes: ((must(notes) as Row[]) ?? []).map((r) => ({
      id: String(r.id), body: String(r.body ?? ''), lat: n(r.lat), lon: n(r.lon), photos: (r.photos as string[]) ?? [], takenAt: String(r.taken_at), byMe: r.created_by === me,
    })),
    checklists: ((must(checks) as Row[]) ?? []).map((r) => {
      const items = (r.items as Array<{ done?: boolean }>) ?? []
      return { id: String(r.id), kind: r.kind as ChecklistRow['kind'], done: items.filter((i) => i.done).length, total: items.length, completedAt: String(r.completed_at) }
    }),
    // a server without the table yet simply has no marks
    marks: marks.error ? [] : ((marks.data as Row[]) ?? []).map((r) => ({ id: String(r.id), kind: r.kind as MarkKind, label: String(r.label ?? ''), lat: Number(r.lat), lon: Number(r.lon), byMe: r.created_by === me })),
    canWrite: access.error ? false : ['write', 'manage'].includes(String(access.data)),
  }
}

/** short-lived links to a note's photos */
export async function photoUrls(paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {}
  const { data, error } = await db().storage.from('field-notes').createSignedUrls(paths, 3600)
  if (error) return {}
  return Object.fromEntries((data ?? []).filter((d) => d.signedUrl && d.path).map((d) => [d.path!, d.signedUrl as string]))
}

// ---- outbox → SPECTRA ----------------------------------------------------------------------------------------------
let running: Promise<number> | null = null
/** Sends what is waiting; returns how many items went. Safe to call often: one run at a time, and ids make a resend harmless. */
export function sendOutbox(): Promise<number> {
  running ??= (async () => {
    let sent = 0
    for (const item of [...outboxNow()]) {
      try { await sendOne(item); await dequeue(item.id); sent++ } catch (e) {
        const msg = e instanceof Error ? e.message : String(e)
        markError(item.id, msg)
        if (/fetch|network|Failed to fetch|Load failed/i.test(msg)) break   // no signal: try again later
      }
    }
    return sent
  })().finally(() => { running = null })
  return running
}

async function sendOne(item: OutItem) {
  if (item.kind === 'checklist') {
    const { error } = await db().from('field_checklists').upsert({
      id: item.id, project_id: item.projectId, building_id: item.buildingId, kind: item.type, items: item.items, notes: item.notes || null,
      completed_at: item.completedAt, device: deviceName(),
    }, { onConflict: 'id', ignoreDuplicates: true })
    if (error) throw new Error(error.message)
    return
  }
  if (item.kind === 'mark') {
    const { error } = await db().from('field_marks').upsert({
      id: item.id, project_id: item.projectId, building_id: item.buildingId, kind: item.type, label: item.label, lat: item.lat, lon: item.lon, device: deviceName(),
    }, { onConflict: 'id', ignoreDuplicates: true })
    if (error) throw new Error(error.message)
    return
  }
  const paths: string[] = []
  for (const p of item.photos) {
    const path = `${item.projectId}/${item.id}/${p.name}`
    const blob = await photoBlob(item.id, p.name)
    if (!blob) continue   // a photo the device no longer has: send the rest
    const { error } = await db().storage.from('field-notes').upload(path, blob, { contentType: p.type, upsert: false })
    if (error && !/exists|Duplicate/i.test(error.message)) throw new Error(error.message)
    paths.push(path)
  }
  const { error } = await db().from('field_notes').upsert({
    id: item.id, project_id: item.projectId, building_id: item.buildingId, body: item.body, lat: item.lat, lon: item.lon,
    accuracy_m: item.accuracyM, photos: paths, taken_at: item.takenAt, device: deviceName(),
  }, { onConflict: 'id', ignoreDuplicates: true })
  if (error) throw new Error(error.message)
}

/** takes one of the person's own marks off the map (needs signal) */
export async function removeMark(id: string): Promise<void> {
  const { error } = await db().from('field_marks').delete().eq('id', id)
  if (error) throw new Error(error.message)
}
