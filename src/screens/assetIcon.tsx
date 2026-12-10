import { Building2, Signpost, SunMedium, UtilityPole } from 'lucide-react'

export function AssetIcon({ type, size = 22 }: { type: string | null; size?: number }) {
  if (type === 'solar_farm') return <SunMedium size={size} />
  if (type === 'power_line') return <UtilityPole size={size} />
  if (type === 'signage') return <Signpost size={size} />
  return <Building2 size={size} />
}
