import { X as Close } from 'lucide-react'
import type { ReactNode } from 'react'
import { useT, type Key } from '../../lib/i18n'

/*
 * Picture help for the two route tools: one small drawing and one short line per step. The drawings carry the
 * numbers that matter (5 m, 0.5 m, the corner order); the line under each says what to do. Shown in full on a tool's
 * first screen, and behind "?" once the tool is in use.
 */
const INK = 'var(--ink)', ACC = 'var(--accent)', MUTE = 'var(--text-2)', ORANGE = '#f2884b', RED = '#e5484d', OK = '#2e9e5b', SOFT = 'var(--s3)'
const line = { fill: 'none', stroke: INK, strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
const dash = { fill: 'none', stroke: MUTE, strokeWidth: 1.4, strokeDasharray: '4 4', strokeLinecap: 'round' as const }
const label = { fontSize: 11, fill: MUTE }
const strong = { fontSize: 12, fontWeight: 600, fill: INK }

function Drone({ x, y }: { x: number; y: number }) {
  return <g>
    <path d={`M${x - 15} ${y - 4}H${x + 15}`} stroke={INK} strokeWidth={2} strokeLinecap="round" />
    <path d={`M${x - 21} ${y - 6}h12M${x + 9} ${y - 6}h12`} stroke={INK} strokeWidth={2} strokeLinecap="round" />
    <rect x={x - 7} y={y - 4} width={14} height={8} rx={3} fill={INK} />
    <circle cx={x} cy={y + 6} r={2.6} fill={ORANGE} />
  </g>
}
const Spot = ({ x, y, n }: { x: number; y: number; n: number }) => <g>
  <circle cx={x} cy={y} r={9} fill={ACC} stroke="#fff" strokeWidth={1.5} />
  <text x={x} y={y + 4} textAnchor="middle" fontSize={11} fontWeight={600} fill="#fff">{n}</text>
</g>
const Cross = ({ x, y, color = RED }: { x: number; y: number; color?: string }) => <path d={`M${x - 9} ${y}h18M${x} ${y - 9}v18`} stroke={color} strokeWidth={2} strokeLinecap="round" />
/** a measured length: a line with end ticks and its figure */
function Dim({ x0, y0, x1, y1, text, above = true, color = INK }: { x0: number; y0: number; x1: number; y1: number; text: string; above?: boolean; color?: string }) {
  const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy), nx = -dy / L, ny = dx / L, t = 4
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, off = above ? -7 : 14
  return <g>
    <path d={`M${x0} ${y0}L${x1} ${y1}M${x0 - nx * t} ${y0 - ny * t}L${x0 + nx * t} ${y0 + ny * t}M${x1 - nx * t} ${y1 - ny * t}L${x1 + nx * t} ${y1 + ny * t}`} stroke={color} strokeWidth={1.4} strokeLinecap="round" fill="none" />
    <text x={mx + (Math.abs(dy) > Math.abs(dx) ? 8 : 0)} y={my + (Math.abs(dy) > Math.abs(dx) ? 4 : off)} textAnchor={Math.abs(dy) > Math.abs(dx) ? 'start' : 'middle'} fontSize={12} fontWeight={600} fill={color}>{text}</text>
  </g>
}
const Art = ({ children }: { children: ReactNode }) => <svg viewBox="0 0 240 150" role="presentation">{children}</svg>
const Ground = ({ y }: { y: number }) => <path d={`M12 ${y}H228`} stroke={MUTE} strokeWidth={1.4} strokeLinecap="round" />

/* ---- wall ---- */
const WallStand = () => <Art>
  <rect x={36} y={22} width={168} height={12} rx={2} fill={INK} />
  <path d="M120 112L52 34M120 112L188 34" {...dash} stroke={ORANGE} />
  <Spot x={52} y={34} n={1} /><Spot x={188} y={34} n={2} />
  <Drone x={120} y={116} />
  <text x={120} y={140} textAnchor="middle" {...strong}>WIDE · RTK fix</text>
</Art>
const WallAim = () => <Art>
  <rect x={30} y={34} width={180} height={104} fill={SOFT} stroke={INK} strokeWidth={2} />
  <rect x={128} y={84} width={34} height={30} fill="none" stroke={MUTE} strokeWidth={1.4} /><rect x={78} y={84} width={34} height={30} fill="none" stroke={MUTE} strokeWidth={1.4} />
  <Cross x={210} y={34} color={MUTE} /><text x={220} y={24} fontSize={15} fontWeight={700} fill={RED}>✗</text>
  <Cross x={58} y={60} /><text x={72} y={58} fontSize={15} fontWeight={700} fill={OK}>✓</text>
  <Dim x0={30} y0={22} x1={58} y1={22} text="0.5 m" />
</Art>
const WallGable = () => <Art>
  <path d="M40 138V78L120 26L200 78V138Z" fill={SOFT} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
  <Spot x={48} y={80} n={1} /><Spot x={192} y={80} n={2} /><Spot x={120} y={34} n={3} />
  <Ground y={138} />
</Art>
const WallMargin = () => <Art>
  <rect x={28} y={20} width={184} height={112} fill="none" stroke={ACC} strokeWidth={1.6} strokeDasharray="6 4" />
  <rect x={52} y={44} width={136} height={88} fill={SOFT} stroke={INK} strokeWidth={2} />
  <Spot x={52} y={44} n={1} /><Spot x={188} y={44} n={2} />
  <path d="M48 88H32m4-4l-4 4 4 4M192 88h16m-4-4l4 4-4 4M120 40V24m-4 4l4-4 4 4" stroke={ACC} strokeWidth={1.8} fill="none" strokeLinecap="round" strokeLinejoin="round" />
  <Ground y={132} /><text x={120} y={146} textAnchor="middle" {...label}>0 m</text>
</Art>
const WallDistance = () => <Art>
  <rect x={30} y={20} width={12} height={112} fill={INK} />
  <rect x={42} y={66} width={26} height={8} fill={INK} /><path d="M68 74V54" stroke={INK} strokeWidth={2} />
  <Drone x={176} y={60} />
  <Dim x0={42} y0={34} x1={176} y1={34} text="5–40 m" />
  <Dim x0={68} y0={96} x1={176} y1={96} text="≥ 5 m" above={false} color={RED} />
  <Ground y={132} />
</Art>
const WallLow = () => <Art>
  <rect x={30} y={16} width={12} height={116} fill={INK} />
  <path d="M42 86H228" stroke={RED} strokeWidth={1.4} strokeDasharray="5 4" />
  <path d="M170 92L42 92M170 92L42 108M170 92L42 124" stroke={ORANGE} strokeWidth={1.6} fill="none" />
  <Drone x={170} y={86} /><Drone x={170} y={40} />
  <path d="M170 44L42 44" stroke={ORANGE} strokeWidth={1.6} />
  <Dim x0={186} y0={86} x1={186} y1={132} text="≥ 2 m" color={RED} />
  <Ground y={132} />
</Art>
/* ---- roof ---- */
const RoofPhoto = () => <Art>
  <path d="M40 118L120 76L200 118" {...line} /><path d="M52 118V140M188 118V140" {...line} /><Ground y={140} />
  <path d="M120 30L58 108M120 30L182 108" {...dash} />
  <path d="M120 32V74" stroke={RED} strokeWidth={1.6} strokeDasharray="3 3" /><circle cx={120} cy={76} r={3.5} fill={RED} />
  <Drone x={120} y={22} />
  <text x={150} y={26} {...strong}>WIDE · RTK</text>
</Art>
const RoofCorners = ({ eave, ridge }: { eave: string; ridge: string }) => <Art>
  <rect x={20} y={10} width={200} height={130} rx={6} fill={SOFT} />
  <path d="M52 112H188L164 42H76Z" fill="rgba(79,91,255,.14)" stroke={ACC} strokeWidth={2} strokeLinejoin="round" />
  <Spot x={52} y={112} n={1} /><Spot x={188} y={112} n={2} /><Spot x={164} y={42} n={3} /><Spot x={76} y={42} n={4} />
  <text x={120} y={131} textAnchor="middle" {...strong}>{eave}</text><text x={120} y={32} textAnchor="middle" {...strong}>{ridge}</text>
  <path d="M120 100V58m-5 6l5-6 5 6" stroke={MUTE} strokeWidth={1.6} fill="none" strokeLinecap="round" strokeLinejoin="round" />
</Art>
const RoofDistance = () => <Art>
  <path d="M30 124L150 72L212 99" {...line} /><Ground y={138} />
  <Drone x={78} y={36} />
  <path d="M80 44L98 94" stroke={ORANGE} strokeWidth={1.6} />
  <Dim x0={152} y0={22} x1={152} y1={70} text="≥ 5 m" color={RED} />
  <text x={98} y={66} {...strong}>5–40 m</text>
</Art>
const RoofPitch = ({ off, on }: { off: string; on: string }) => <Art>
  <path d="M120 12V138" stroke={MUTE} strokeWidth={1} strokeDasharray="3 4" />
  <path d="M14 116L104 76" {...line} /><path d="M136 116L226 76" {...line} />
  {[30, 58, 86].map((x) => <g key={x}><circle cx={x} cy={40} r={4} fill={INK} /><path d={`M${x} 44V${118 - ((x - 14) * 40) / 90 - 4}`} stroke={ORANGE} strokeWidth={1.5} /></g>)}
  {[0, 1, 2].map((i) => { const x = 152 + i * 28, y = 109 - i * 12.4; return <g key={i}><circle cx={x - 16} cy={y - 36} r={4} fill={INK} /><path d={`M${x - 16} ${y - 32}L${x} ${y}`} stroke={ORANGE} strokeWidth={1.5} /></g> })}
  <text x={60} y={140} textAnchor="middle" {...strong}>{off}</text><text x={182} y={140} textAnchor="middle" {...strong}>{on}</text>
</Art>
const Tiles = ({ x, y, turn }: { x: number; y: number; turn: number }) => <g>
  <clipPath id={`tile${x}`}><rect x={x} y={y} width={84} height={64} rx={4} /></clipPath>
  <rect x={x} y={y} width={84} height={64} rx={4} fill={SOFT} stroke={INK} strokeWidth={2} />
  <g clipPath={`url(#tile${x})`}><g transform={`rotate(${turn} ${x + 42} ${y + 32})`} stroke={MUTE} strokeWidth={1.3}>
    {[-16, 0, 16, 32, 48, 64, 80].map((d) => <path key={d} d={`M${x - 20} ${y + d}H${x + 104}`} />)}
    {[-10, 14, 38, 62, 86].map((d) => <path key={d} d={`M${x + d} ${y - 20}V${y + 84}`} />)}
  </g></g>
</g>
const RoofLock = () => <Art>
  <Tiles x={22} y={42} turn={9} /><Tiles x={134} y={42} turn={0} />
  <path d="M110 74h18m-5-5l5 5-5 5" stroke={ACC} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
  <text x={64} y={30} textAnchor="middle" {...strong}>7x</text>
  <text x={176} y={30} textAnchor="middle" fontSize={15} fontWeight={700} fill={OK}>✓</text>
</Art>
const RoofCourses = () => <Art>
  {[24, 46, 68, 90, 112, 134].map((y) => <path key={y} d={`M24 ${y}H216`} stroke={MUTE} strokeWidth={1.3} />)}
  <rect x={40} y={20} width={74} height={52} fill="rgba(242,136,75,.18)" stroke={ORANGE} strokeWidth={2} />
  <rect x={40} y={64} width={74} height={52} fill="rgba(242,136,75,.18)" stroke={ORANGE} strokeWidth={2} />
  <Dim x0={150} y0={46} x1={150} y1={68} text="32–34 cm" />
</Art>
const RoofFaces = () => <Art>
  <rect x={20} y={10} width={200} height={130} rx={6} fill={SOFT} />
  <path d="M44 120H196L162 75H78Z" fill="rgba(79,91,255,.14)" stroke={ACC} strokeWidth={2} strokeLinejoin="round" />
  <path d="M78 75H162L196 30H44Z" fill="rgba(79,91,255,.08)" stroke={ACC} strokeWidth={2} strokeDasharray="5 4" strokeLinejoin="round" />
  <circle cx={120} cy={100} r={11} fill={INK} /><text x={120} y={104} textAnchor="middle" fontSize={11} fontWeight={600} fill="#fff">1</text>
  <circle cx={120} cy={52} r={11} fill={INK} /><text x={120} y={56} textAnchor="middle" fontSize={11} fontWeight={600} fill="#fff">2</text>
  <rect x={176} y={86} width={30} height={22} rx={11} fill={INK} /><path d="M191 91v12M185 97h12" stroke="#fff" strokeWidth={2} strokeLinecap="round" />
</Art>
const Battery = ({ x, y, level }: { x: number; y: number; level: number }) => <g>
  <rect x={x} y={y} width={34} height={18} rx={4} fill="none" stroke={INK} strokeWidth={2} /><rect x={x + 34} y={y + 5} width={4} height={8} rx={1} fill={INK} />
  <rect x={x + 3} y={y + 3} width={28 * level} height={12} rx={2} fill={level > 0.3 ? OK : RED} />
</g>
const Batteries = () => <Art>
  {[0, 1, 2].map((n) => <g key={n}>
    <rect x={22 + n * 70} y={38} width={56} height={44} rx={8} fill={SOFT} stroke={INK} strokeWidth={2} />
    <text x={50 + n * 70} y={65} textAnchor="middle" fontSize={11} fontWeight={600} fill={INK}>KMZ {n + 1}</text>
    <Battery x={33 + n * 70} y={98} level={1} />
  </g>)}
  <text x={120} y={136} textAnchor="middle" {...label}>≤ 150 · 1 battery</text>
</Art>
/* ---- pitch, solar ---- */
const SlopeAim = () => <Art>
  <path d="M30 122L150 78" stroke={INK} strokeWidth={5} strokeLinecap="round" /><Ground y={134} />
  <path d="M196 30L52 114M196 30L134 84" {...dash} stroke={ORANGE} />
  <Spot x={52} y={114} n={1} /><Spot x={134} y={84} n={2} />
  <Drone x={198} y={24} />
</Art>
const SlopeThree = () => <Art>
  <path d="M40 118H170L200 52H70Z" fill={SOFT} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
  <Spot x={72} y={108} n={1} /><Spot x={102} y={62} n={2} /><Spot x={168} y={92} n={3} />
  <Dim x0={72} y0={134} x1={168} y1={134} text="> 1 m" above={false} />
</Art>
const SolarSquare = () => <Art>
  <path d="M30 124L170 86" stroke={INK} strokeWidth={5} strokeLinecap="round" /><Ground y={138} />
  <path d="M100 105L118 39" stroke={ORANGE} strokeWidth={1.8} />
  <path d="M90 100l5 1.5-1.5 5" fill="none" stroke={INK} strokeWidth={1.4} />
  <Drone x={119} y={30} />
  <text x={150} y={36} {...strong}>≥ −70°</text>
  <text x={184} y={104} {...strong}>15°</text>
</Art>
const SolarGsd = () => <Art>
  <rect x={40} y={96} width={160} height={34} fill={SOFT} stroke={INK} strokeWidth={2} />
  {[72, 104, 136, 168].map((x) => <path key={x} d={`M${x} 96V130`} stroke={MUTE} strokeWidth={1.2} />)}
  <path d="M120 34L70 96M120 34L170 96" {...dash} />
  <Drone x={120} y={26} />
  <Dim x0={22} y0={30} x1={22} y1={96} text="≤ 29.5 m" color={RED} />
  <text x={168} y={52} {...strong}>T + V</text>
</Art>
const OneHeading = () => <Art>
  <rect x={20} y={10} width={200} height={130} rx={6} fill={SOFT} />
  <path d="M44 124H196V75H44Z" fill="rgba(79,91,255,.14)" stroke={ACC} strokeWidth={2} /><path d="M44 75H196V26H44Z" fill="rgba(79,91,255,.08)" stroke={ACC} strokeWidth={2} />
  <path d="M44 75H196" stroke={INK} strokeWidth={3} />
  {[[90, 100], [150, 100], [90, 50], [150, 50]].map(([x, y]) => <path key={`${x}${y}`} d={`M${x} ${y! + 12}V${y! - 12}m-6 7l6-7 6 7`} stroke={ORANGE} strokeWidth={2.2} fill="none" strokeLinecap="round" strokeLinejoin="round" />)}
</Art>
/* ---- after the flight ---- */
const CheckRoute = () => <Art>
  <path d="M70 22h70l30 30v76H70Z" fill={SOFT} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
  <path d="M140 22v30h30" fill="none" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
  <text x={120} y={98} textAnchor="middle" fontSize={14} fontWeight={700} fill={INK}>KMZ</text>
  <path d="M86 70h30l8-8M124 70h24" stroke={ACC} strokeWidth={2} fill="none" strokeLinecap="round" />
</Art>
const CheckPhotos = () => <Art>
  {[2, 1, 0].map((n) => <rect key={n} x={58 + n * 14} y={30 + n * 12} width={96} height={72} rx={6} fill={n ? SOFT : '#fff'} stroke={INK} strokeWidth={2} />)}
  <path d="M66 126l26-30 18 18 14-12 22 24Z" fill="none" />
  <text x={106} y={84} textAnchor="middle" fontSize={11} fontWeight={600} fill={INK}>SD · JPG</text>
</Art>
const CheckDots = () => <Art>
  {Array.from({ length: 24 }, (_, i) => { const c = i % 6, r = Math.floor(i / 6), col = i === 9 ? RED : i === 14 ? ORANGE : i === 20 ? '#e0b100' : '#9aa09d'
    return <circle key={i} cx={50 + c * 28} cy={30 + r * 28} r={8} fill={col} /> })}
</Art>
const CheckRetake = () => <Art>
  {Array.from({ length: 24 }, (_, i) => { const c = i % 6, r = Math.floor(i / 6); return <circle key={i} cx={50 + c * 28} cy={30 + r * 28} r={6} fill="#9aa09d" opacity={0.3} /> })}
  <path d="M120 58L106 86L162 114" fill="none" stroke={ORANGE} strokeWidth={2} strokeDasharray="5 3" />
  {[[120, 58, RED], [106, 86, ORANGE]].map(([x, y, c]) => <circle key={String(x)} cx={x as number} cy={y as number} r={8} fill={c as string} stroke="#fff" strokeWidth={1.5} />)}
  <circle cx={162} cy={114} r={8} fill="#e0b100" stroke="#fff" strokeWidth={1.5} />
</Art>
/* ---- both ---- */
const Flow = () => <Art>
  {[['Preview', 22], ['KMZ', 94], ['Pilot 2', 166]].map(([text, x]) => <g key={text}>
    <rect x={x as number} y={50} width={52} height={40} rx={10} fill={SOFT} stroke={INK} strokeWidth={2} />
    <text x={(x as number) + 26} y={75} textAnchor="middle" fontSize={11} fontWeight={600} fill={INK}>{text}</text>
  </g>)}
  <path d="M78 70h12m-4-4l4 4-4 4M150 70h12m-4-4l4 4-4 4" stroke={ACC} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
  <path d="M192 128V104" stroke={ORANGE} strokeWidth={1.6} strokeDasharray="3 3" /><Drone x={192} y={100} />
  <path d="M176 132h32" stroke={INK} strokeWidth={3} strokeLinecap="round" />
</Art>

export type Guide = 'wall' | 'roof' | 'check' | 'solar' | 'slope'
function steps(which: Guide, t: (k: Key) => string): Array<{ art: ReactNode; text: Key }> {
  if (which === 'check') return [
    { art: <CheckRoute />, text: 'hc1' }, { art: <CheckPhotos />, text: 'hc2' }, { art: <CheckDots />, text: 'hc3' }, { art: <CheckRetake />, text: 'hc4' },
  ]
  if (which === 'slope') return [{ art: <SlopeAim />, text: 'hs1' }, { art: <SlopeThree />, text: 'hs2' }]
  if (which === 'solar') return [
    { art: <RoofPhoto />, text: 'hr1' }, { art: <RoofCorners eave={t('hEave')} ridge={t('hRidge')} />, text: 'hr2' }, { art: <SlopeAim />, text: 'ho3' },
    { art: <SolarGsd />, text: 'ho2' }, { art: <RoofFaces />, text: 'hr8' }, { art: <OneHeading />, text: 'ho4' }, { art: <SolarSquare />, text: 'ho1' }, { art: <Batteries />, text: 'hr9' }, { art: <Flow />, text: 'hr7' },
  ]
  return which === 'wall'
    ? [
        { art: <WallStand />, text: 'hw1' }, { art: <WallAim />, text: 'hw2' }, { art: <WallGable />, text: 'hw3' }, { art: <WallMargin />, text: 'hw4' },
        { art: <WallDistance />, text: 'hw5' }, { art: <WallLow />, text: 'hw6' }, { art: <Batteries />, text: 'hr9' }, { art: <Flow />, text: 'hw7' },
      ]
    : [
        { art: <RoofPhoto />, text: 'hr1' }, { art: <RoofCorners eave={t('hEave')} ridge={t('hRidge')} />, text: 'hr2' }, { art: <RoofDistance />, text: 'hr3' },
        { art: <RoofPitch off={t('rrOff')} on={t('rrOn')} />, text: 'hr4' }, { art: <RoofLock />, text: 'hr5' }, { art: <RoofCourses />, text: 'hr6' }, { art: <RoofFaces />, text: 'hr8' }, { art: <Batteries />, text: 'hr9' }, { art: <Flow />, text: 'hr7' },
      ]
}

/** the steps as cards: a number, a drawing, one line */
export function GuideSteps({ which }: { which: Guide }) {
  const t = useT()
  return (
    <ol className="guide">
      {steps(which, t).map((s, i) => (
        <li key={s.text} className="guideStep">
          <div className="guideArt">{s.art}</div>
          <p><span className="guideNo">{i + 1}</span>{t(s.text)}</p>
        </li>
      ))}
    </ol>
  )
}

/** the same steps over the whole screen, from the "?" button */
export function GuideSheet({ which, onClose }: { which: Guide; onClose(): void }) {
  const t = useT()
  return (
    <div className="preview" role="dialog" aria-label={t('rrHow')}>
      <header className="previewTop">
        <h2 className="grow">{t('rrHow')}</h2>
        <button className="rbtn" aria-label={t('back')} onClick={onClose}><Close size={20} /></button>
      </header>
      <div className="guideBody">
        <GuideSteps which={which} />
        {(which === 'roof' || which === 'solar') && <ul className="guideNotes">{(['rrHelp6', 'rrHelp7'] as Key[]).map((k) => <li key={k}>{t(k)}</li>)}</ul>}
      </div>
    </div>
  )
}
