/*
 * What a DJI photo says about how it was taken, read from the file itself: the XMP block (position, heights, gimbal,
 * laser range finder, RTK) and the EXIF 35 mm focal length. Nothing is filled in when the file does not say it.
 */
export interface PhotoMeta {
  lat: number | null; lon: number | null
  /** height above the ellipsoid, and above the take-off point */
  absAlt: number | null; relAlt: number | null
  gimbalYaw: number | null; gimbalPitch: number | null; gimbalRoll: number | null
  flightYaw: number | null
  lrfDistance: number | null; lrfAbsAlt: number | null; lrfOk: boolean
  /** where the laser hit (the centre of the photo); optional so older callers need not give it */
  lrfLat?: number | null; lrfLon?: number | null
  /** 50 = RTK fix. A zoom-lens photo can say GpsStatus "RTK" without this flag, so only the flag counts. */
  rtkFlag: number | null
  imageSource: string | null; model: string | null
  takenAt: string | null
  focal35: number | null
  width: number | null; height: number | null
}

const num = (s: string | undefined) => { const n = s == null ? NaN : Number(s); return Number.isFinite(n) ? n : null }

export function parseXmp(xmp: string): Omit<PhotoMeta, 'focal35' | 'width' | 'height'> {
  const at = (name: string) => xmp.match(new RegExp(`${name}\\s*=\\s*"([^"]*)"`))?.[1] ?? xmp.match(new RegExp(`<${name}>([^<]*)</${name}>`))?.[1]
  const d = (name: string) => num(at(`drone-dji:${name}`))
  return {
    lat: d('GpsLatitude'), lon: d('GpsLongitude') ?? d('GpsLongtitude'),
    absAlt: d('AbsoluteAltitude'), relAlt: d('RelativeAltitude'),
    gimbalYaw: d('GimbalYawDegree'), gimbalPitch: d('GimbalPitchDegree'), gimbalRoll: d('GimbalRollDegree'),
    flightYaw: d('FlightYawDegree'),
    lrfDistance: d('LRFTargetDistance'), lrfAbsAlt: d('LRFTargetAbsAlt'), lrfLat: d('LRFTargetLat'), lrfLon: d('LRFTargetLon'), lrfOk: (at('drone-dji:LRFStatus') ?? '').toLowerCase() === 'normal',
    rtkFlag: d('RtkFlag'),
    imageSource: at('drone-dji:ImageSource') ?? null, model: at('drone-dji:DroneModel') ?? at('tiff:Model') ?? null,
    takenAt: at('xmp:CreateDate') ?? null,
  }
}

/** FocalLengthIn35mmFilm (0xA405) and the pixel size from the EXIF block of a JPEG */
function readExif(buf: ArrayBuffer): { focal35: number | null; width: number | null; height: number | null } {
  const v = new DataView(buf)
  const out = { focal35: null as number | null, width: null as number | null, height: null as number | null }
  if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return out
  let p = 2
  while (p + 4 <= v.byteLength) {
    if (v.getUint8(p) !== 0xff) break
    const marker = v.getUint8(p + 1), len = v.getUint16(p + 2)
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {   // start of frame: the real size
      out.height = v.getUint16(p + 5); out.width = v.getUint16(p + 7)
      break
    }
    if (marker === 0xe1 && v.getUint32(p + 4) === 0x45786966 && out.focal35 == null) {   // "Exif"
      const t = p + 10, le = v.getUint16(t) === 0x4949
      const u16 = (o: number) => v.getUint16(o, le), u32 = (o: number) => v.getUint32(o, le)
      const find = (ifd: number, tag: number): number | null => {
        if (ifd + 2 > v.byteLength) return null
        const n = u16(ifd)
        for (let i = 0; i < n; i++) { const e = ifd + 2 + i * 12; if (e + 12 > v.byteLength) return null; if (u16(e) === tag) return e }
        return null
      }
      const sub = find(t + u32(t + 4), 0x8769)
      if (sub != null) {
        const e = find(t + u32(sub + 8), 0xa405)
        if (e != null) { const f = u16(e + 8); if (f > 0) out.focal35 = f }
      }
    }
    if (marker === 0xda) break
    p += 2 + len
  }
  return out
}

export async function readPhotoMeta(file: Blob): Promise<PhotoMeta> {
  // the EXIF and XMP blocks sit at the start of the file; DJI's thumbnail and maker notes can push them back a little
  const head = await file.slice(0, Math.min(file.size, 1024 * 1024)).arrayBuffer()
  const text = new TextDecoder('latin1').decode(head)
  const a = text.indexOf('<x:xmpmeta'), b = text.indexOf('</x:xmpmeta>')
  if (a < 0 || b < 0) throw new Error('no-xmp')
  let exif = readExif(head)
  if (exif.width == null) exif = { ...exif, ...(({ width, height }) => ({ width, height }))(readExif(await file.arrayBuffer())) }
  return { ...parseXmp(text.slice(a, b)), ...exif }
}
