/* Small line drawings that show what a flight setting means. One accent colour; the rest in ink greys. */
const A = '#4f5bff', INK = '#171918', MUTE = '#9a9e9c', SOFT = 'rgba(79,91,255,.12)'

function Drone({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <line x1={-14} y1={0} x2={14} y2={0} stroke={INK} strokeWidth={2} strokeLinecap="round" />
      <ellipse cx={-16} cy={-3} rx={7} ry={1.6} fill={MUTE} />
      <ellipse cx={16} cy={-3} rx={7} ry={1.6} fill={MUTE} />
      <rect x={-6} y={-3} width={12} height={7} rx={3} fill={INK} />
      <circle cx={0} cy={7} r={2.4} fill={A} />
    </g>
  )
}

export type IllusKind = 'altitude' | 'overlap' | 'gimbal' | 'nadir' | 'course' | 'speed' | 'sun' | 'wind' | 'wall' | 'repeat' | 'rtk' | 'oblique' | 'evening'

export function Illus({ kind }: { kind: IllusKind }) {
  return (
    <svg viewBox="0 0 120 80" width="100%" height="100%" aria-hidden="true">
      {kind === 'altitude' && <>
        <line x1={8} y1={70} x2={112} y2={70} stroke={MUTE} strokeWidth={1.5} />
        <path d="M60 22 L28 70 L92 70 Z" fill={SOFT} />
        <Drone x={60} y={16} />
        <line x1={100} y1={18} x2={100} y2={68} stroke={A} strokeWidth={1.5} strokeDasharray="3 3" />
        <path d="M96 22 L100 16 L104 22 M96 64 L100 70 L104 64" fill="none" stroke={A} strokeWidth={1.5} />
      </>}
      {kind === 'overlap' && <>
        {[0, 1, 2].map((i) => <rect key={i} x={14 + i * 26} y={14} width={44} height={30} rx={3} fill={SOFT} stroke={A} strokeWidth={1.4} />)}
        {[0, 1, 2].map((i) => <rect key={`b${i}`} x={14 + i * 26} y={36} width={44} height={30} rx={3} fill="none" stroke={MUTE} strokeWidth={1.2} strokeDasharray="3 2" />)}
        <path d="M14 8 L110 8" stroke={INK} strokeWidth={1.4} markerEnd="url(#arr)" />
        <defs><marker id="arr" viewBox="0 0 6 6" refX={5} refY={3} markerWidth={6} markerHeight={6} orient="auto"><path d="M0 0 L6 3 L0 6 Z" fill={INK} /></marker></defs>
      </>}
      {(kind === 'gimbal' || kind === 'nadir') && <>
        <line x1={8} y1={70} x2={112} y2={70} stroke={MUTE} strokeWidth={1.5} />
        <Drone x={60} y={20} />
        {kind === 'nadir'
          ? <><line x1={60} y1={30} x2={60} y2={68} stroke={A} strokeWidth={2} strokeDasharray="4 3" /><text x={66} y={52} fontSize={10} fill={A}>−90°</text></>
          : <><line x1={60} y1={30} x2={92} y2={62} stroke={A} strokeWidth={2} strokeDasharray="4 3" />
            <path d="M60 46 A16 16 0 0 0 72 42" fill="none" stroke={INK} strokeWidth={1.2} /><text x={76} y={44} fontSize={10} fill={INK}>θ</text></>}
      </>}
      {kind === 'oblique' && <>
        <line x1={8} y1={70} x2={112} y2={70} stroke={MUTE} strokeWidth={1.5} />
        <path d="M40 70 L52 40 L68 40 L80 70 Z" fill={SOFT} stroke={A} strokeWidth={1.2} />
        {[[22, 18, 46, 48], [98, 18, 74, 48], [60, 12, 60, 38]].map(([x, y, tx, ty], i) => (
          <g key={i}><Drone x={x!} y={y!} s={0.7} /><line x1={x} y1={y! + 6} x2={tx} y2={ty} stroke={A} strokeWidth={1.4} strokeDasharray="3 3" /></g>
        ))}
      </>}
      {kind === 'course' && <>
        <rect x={12} y={10} width={96} height={60} rx={6} fill={SOFT} stroke={A} strokeWidth={1.2} />
        <path d="M22 18 H98 V30 H22 V42 H98 V54 H22 V62" fill="none" stroke={INK} strokeWidth={1.6} strokeLinejoin="round" />
        <circle cx={22} cy={18} r={3} fill={A} />
      </>}
      {kind === 'speed' && <>
        <Drone x={70} y={36} />
        {[0, 1, 2].map((i) => <line key={i} x1={14 + i * 4} y1={28 + i * 8} x2={42 + i * 4} y2={28 + i * 8} stroke={MUTE} strokeWidth={2} strokeLinecap="round" />)}
        <text x={60} y={68} fontSize={10} fill={INK}>m/s</text>
      </>}
      {kind === 'sun' && <>
        <circle cx={44} cy={36} r={13} fill="#f1c232" />
        {Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4; return <line key={i} x1={44 + 18 * Math.cos(a)} y1={36 + 18 * Math.sin(a)} x2={44 + 24 * Math.cos(a)} y2={36 + 24 * Math.sin(a)} stroke="#f1c232" strokeWidth={2.4} strokeLinecap="round" /> })}
        <rect x={74} y={44} width={34} height={22} rx={2} fill={SOFT} stroke={A} strokeWidth={1.2} transform="skewX(-12)" />
      </>}
      {kind === 'evening' && <>
        <line x1={8} y1={62} x2={112} y2={62} stroke={MUTE} strokeWidth={1.5} />
        <path d="M30 62 A18 18 0 0 1 66 62" fill="#f2884b" />
        <path d="M72 62 L80 46 L104 46 L112 62" fill={SOFT} stroke={A} strokeWidth={1.2} />
        <circle cx={92} cy={54} r={4} fill="#e5484d" opacity={0.8} />
      </>}
      {kind === 'wind' && <>
        <path d="M14 30 H70 a8 8 0 1 0 -8 -8" fill="none" stroke={A} strokeWidth={2} strokeLinecap="round" />
        <path d="M14 44 H88 a8 8 0 1 1 -8 8" fill="none" stroke={MUTE} strokeWidth={2} strokeLinecap="round" />
        <path d="M14 58 H54" fill="none" stroke={MUTE} strokeWidth={2} strokeLinecap="round" />
      </>}
      {kind === 'wall' && <>
        <rect x={84} y={8} width={26} height={64} fill={SOFT} stroke={A} strokeWidth={1.2} />
        {[0, 1, 2, 3].map((r) => [0, 1].map((c) => <rect key={`${r}${c}`} x={89 + c * 10} y={14 + r * 14} width={6} height={8} fill="#fff" stroke={A} strokeWidth={0.8} />))}
        <Drone x={34} y={38} />
        <line x1={48} y1={46} x2={82} y2={46} stroke={INK} strokeWidth={1.2} strokeDasharray="3 3" />
        <path d="M52 42 L48 46 L52 50 M78 42 L82 46 L78 50" fill="none" stroke={INK} strokeWidth={1.2} />
      </>}
      {kind === 'repeat' && <>
        <rect x={12} y={10} width={96} height={60} rx={6} fill="#fff" stroke={MUTE} strokeWidth={1.2} />
        <path d="M22 20 H98 V36 H22 V52 H98" fill="none" stroke={MUTE} strokeWidth={4} strokeLinejoin="round" opacity={0.35} />
        <path d="M22 20 H98 V36 H22 V52 H98" fill="none" stroke={A} strokeWidth={1.6} strokeLinejoin="round" />
        <text x={24} y={66} fontSize={9} fill={INK}>ครั้งที่ 1 = 2 = 3…</text>
      </>}
      {kind === 'rtk' && <>
        <Drone x={60} y={40} />
        {[0, 1, 2].map((i) => <path key={i} d={`M${46 - i * 8} ${26 - i * 6} A${20 + i * 10} ${20 + i * 10} 0 0 1 ${74 + i * 8} ${26 - i * 6}`} fill="none" stroke={A} strokeWidth={1.6} opacity={1 - i * 0.3} />)}
        <text x={44} y={70} fontSize={11} fill={INK} fontWeight={600}>RTK FIX</text>
      </>}
    </svg>
  )
}
