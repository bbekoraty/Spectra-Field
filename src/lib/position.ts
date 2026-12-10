import { useCallback, useState } from 'react'
import { readJson, writeJson } from './store'

export interface Pos { lat: number; lon: number; acc: number | null }
/** The device's position, remembered between visits so the tools open on the last place even without a fix. */
export function usePosition(): { pos: Pos | null; at: string | null; busy: boolean; error: string | null; locate(): void } {
  const kept = readJson<Pos>('pos')
  const [pos, setPos] = useState<Pos | null>(kept?.data ?? null)
  const [at, setAt] = useState<string | null>(kept?.at ?? null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const locate = useCallback(() => {
    if (!navigator.geolocation) { setError('GPS'); return }
    setBusy(true); setError(null)
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const v = { lat: p.coords.latitude, lon: p.coords.longitude, acc: Number.isFinite(p.coords.accuracy) ? Math.round(p.coords.accuracy) : null }
        writeJson('pos', v); setPos(v); setAt(new Date().toISOString()); setBusy(false)
      },
      (e) => { setError(e.message); setBusy(false) },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 10000 },
    )
  }, [])
  return { pos, at, busy, error, locate }
}
export const lastPosition = (): Pos | null => readJson<Pos>('pos')?.data ?? null
