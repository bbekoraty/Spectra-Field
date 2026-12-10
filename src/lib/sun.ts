/*
 * Where the sun is, and when it rises and sets, from a position and a time (NOAA's solar equations; good to a
 * fraction of a degree and about a minute). Worked out on the device: no signal needed.
 */
const rad = (d: number) => (d * Math.PI) / 180
const deg = (r: number) => (r * 180) / Math.PI

function terms(date: Date) {
  const T = (date.getTime() / 86400000 + 2440587.5 - 2451545) / 36525
  const L0 = (((280.46646 + T * (36000.76983 + T * 0.0003032)) % 360) + 360) % 360
  const M = 357.52911 + T * (35999.05029 - 0.0001537 * T)
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T)
  const C = Math.sin(rad(M)) * (1.914602 - T * (0.004817 + 0.000014 * T)) + Math.sin(rad(2 * M)) * (0.019993 - 0.000101 * T) + Math.sin(rad(3 * M)) * 0.000289
  const omega = 125.04 - 1934.136 * T
  const lambda = L0 + C - 0.00569 - 0.00478 * Math.sin(rad(omega))
  const eps = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60 + 0.00256 * Math.cos(rad(omega))
  const decl = deg(Math.asin(Math.sin(rad(eps)) * Math.sin(rad(lambda))))
  const y = Math.tan(rad(eps / 2)) ** 2
  const eqTime = 4 * deg(y * Math.sin(2 * rad(L0)) - 2 * e * Math.sin(rad(M)) + 4 * e * y * Math.sin(rad(M)) * Math.cos(2 * rad(L0))
    - 0.5 * y * y * Math.sin(4 * rad(L0)) - 1.25 * e * e * Math.sin(2 * rad(M)))
  return { decl, eqTime }
}

/** azimuth: degrees clockwise from north; elevation: degrees above the horizon (negative = below) */
export function sunAt(date: Date, lat: number, lon: number): { azimuth: number; elevation: number } {
  const { decl, eqTime } = terms(date)
  const utcMin = date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60
  const tst = (((utcMin + eqTime + 4 * lon) % 1440) + 1440) % 1440
  const ha = tst / 4 - 180
  const cosZen = Math.sin(rad(lat)) * Math.sin(rad(decl)) + Math.cos(rad(lat)) * Math.cos(rad(decl)) * Math.cos(rad(ha))
  const zen = Math.acos(Math.max(-1, Math.min(1, cosZen)))
  const den = Math.cos(rad(lat)) * Math.sin(zen)
  let azimuth = 0
  if (Math.abs(den) > 1e-6) {
    const a = deg(Math.acos(Math.max(-1, Math.min(1, (Math.sin(rad(lat)) * Math.cos(zen) - Math.sin(rad(decl))) / den))))
    azimuth = ha > 0 ? (a + 180) % 360 : (540 - a) % 360
  }
  return { azimuth, elevation: 90 - deg(zen) }
}

/** sunrise, solar noon and sunset of the local day `day` falls in (null where the sun does not rise or set) */
export function sunTimes(day: Date, lat: number, lon: number): { rise: Date | null; noon: Date; set: Date | null } {
  const noonLocal = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12)
  const { decl, eqTime } = terms(noonLocal)
  const base = Date.UTC(noonLocal.getUTCFullYear(), noonLocal.getUTCMonth(), noonLocal.getUTCDate())
  const noonMin = 720 - 4 * lon - eqTime
  const at = (min: number) => new Date(base + min * 60000)
  const c = Math.cos(rad(90.833)) / (Math.cos(rad(lat)) * Math.cos(rad(decl))) - Math.tan(rad(lat)) * Math.tan(rad(decl))
  if (c < -1 || c > 1) return { rise: null, noon: at(noonMin), set: null }
  const ha = deg(Math.acos(c))
  return { rise: at(noonMin - 4 * ha), noon: at(noonMin), set: at(noonMin + 4 * ha) }
}
