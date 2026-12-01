// Original logo mark and illustrations for Abbas Public School (replaceable with real artwork/photos).
import type { CSSProperties } from 'react';

export function LogoMark({ className = 'size-10' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="lg-shield" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#38BDF8" /><stop offset="1" stopColor="#0284C7" /></linearGradient>
      </defs>
      <path d="M24 3 6 9v13c0 11.5 7.6 19.8 18 23 10.4-3.2 18-11.5 18-23V9L24 3Z" fill="url(#lg-shield)" />
      <path d="M24 3 6 9v13c0 11.5 7.6 19.8 18 23V3Z" fill="#fff" opacity=".12" />
      <path d="M13 22.5c4-1.6 7.6-1.2 11 1.2 3.4-2.4 7-2.8 11-1.2v11c-4-1.6-7.6-1.2-11 1.2-3.4-2.4-7-2.8-11-1.2v-11Z" fill="#fff" />
      <path d="M24 23.7v11.2" stroke="#0284C7" strokeWidth="1.4" />
      <path d="m24 9.5 1.9 3.9 4.3.6-3.1 3 .7 4.2-3.8-2-3.8 2 .7-4.2-3.1-3 4.3-.6L24 9.5Z" fill="#FDE68A" />
    </svg>
  );
}

export function Logo({ light = false, compact = false }: { light?: boolean; compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark className="size-10 shrink-0 drop-shadow-sm" />
      {!compact && (
        <span className="leading-tight">
          <span className={`block font-display text-[1.05rem] font-bold ${light ? 'text-white' : 'text-navy'}`}>Abbas Public School</span>
          <span className={`block text-[0.68rem] font-medium tracking-wide ${light ? 'text-sky-200' : 'text-brand'}`}>Learn Today, Lead Tomorrow</span>
        </span>
      )}
    </span>
  );
}

/** Stylised illustration of the campus with students — used in the hero. */
export function CampusIllustration({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 560 420" className={className} role="img" aria-label="Illustration of the Abbas Public School campus with students">
      <defs>
        <linearGradient id="ci-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#BAE6FD" /><stop offset="1" stopColor="#F0F9FF" /></linearGradient>
        <linearGradient id="ci-bld" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffffff" /><stop offset="1" stopColor="#E0F2FE" /></linearGradient>
        <linearGradient id="ci-roof" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#0284C7" /><stop offset="1" stopColor="#38BDF8" /></linearGradient>
        <clipPath id="ci-clip"><rect width="560" height="420" rx="32" /></clipPath>
      </defs>
      <g clipPath="url(#ci-clip)">
        <rect width="560" height="420" fill="url(#ci-sky)" />
        <circle cx="462" cy="78" r="34" fill="#FDE68A" opacity=".9" />
        <g fill="#fff" opacity=".9"><ellipse cx="120" cy="70" rx="44" ry="14" /><ellipse cx="150" cy="60" rx="30" ry="14" /><ellipse cx="360" cy="54" rx="36" ry="11" /></g>
        <path d="M0 300 Q140 260 280 292 T560 280 V420 H0Z" fill="#BBF7D0" />
        <path d="M0 330 Q160 300 300 326 T560 318 V420 H0Z" fill="#86EFAC" />
        {/* main building */}
        <rect x="120" y="150" width="320" height="150" rx="6" fill="url(#ci-bld)" stroke="#BAE6FD" strokeWidth="2" />
        <path d="M108 154 280 92l172 62Z" fill="url(#ci-roof)" />
        <rect x="246" y="118" width="68" height="30" rx="4" fill="#fff" />
        <text x="280" y="138" textAnchor="middle" fontSize="11" fontWeight="700" fill="#0284C7" fontFamily="Poppins">APS</text>
        <circle cx="280" cy="110" r="0" />
        {[0, 1, 2, 3].map((i) => <rect key={`w1${i}`} x={146 + i * 34} y="176" width="22" height="26" rx="4" fill="#7DD3FC" opacity=".8" />)}
        {[0, 1, 2, 3].map((i) => <rect key={`w2${i}`} x={330 + i * 26} y="176" width="16" height="26" rx="4" fill="#7DD3FC" opacity=".8" />)}
        {[0, 1, 2, 3].map((i) => <rect key={`w3${i}`} x={146 + i * 34} y="222" width="22" height="26" rx="4" fill="#7DD3FC" opacity=".8" />)}
        {[0, 1, 2, 3].map((i) => <rect key={`w4${i}`} x={330 + i * 26} y="222" width="16" height="26" rx="4" fill="#7DD3FC" opacity=".8" />)}
        <rect x="258" y="232" width="44" height="68" rx="6" fill="#0284C7" />
        <rect x="262" y="236" width="17" height="60" rx="3" fill="#38BDF8" /><rect x="281" y="236" width="17" height="60" rx="3" fill="#38BDF8" />
        {/* flag */}
        <line x1="470" y1="300" x2="470" y2="170" stroke="#475569" strokeWidth="3" />
        <path d="M471 172h44v28h-44Z" fill="#16A34A" /><path d="M471 172h12v28h-12Z" fill="#fff" />
        <circle cx="502" cy="186" r="7" fill="#fff" /><circle cx="505" cy="184" r="6" fill="#16A34A" />
        {/* trees */}
        <g><rect x="62" y="250" width="8" height="50" fill="#92400E" /><circle cx="66" cy="240" r="30" fill="#22C55E" /><circle cx="50" cy="252" r="18" fill="#16A34A" /></g>
        <g><rect x="512" y="262" width="7" height="40" fill="#92400E" /><circle cx="515" cy="252" r="22" fill="#22C55E" /></g>
        {/* students */}
        {[{ x: 170, c: '#0284C7', h: '#1E293B' }, { x: 205, c: '#F59E0B', h: '#78350F' }, { x: 360, c: '#38BDF8', h: '#1E293B' }, { x: 395, c: '#0F172A', h: '#451A03' }].map((s, i) => (
          <g key={i} transform={`translate(${s.x} 300)`}>
            <rect x="-9" y="-36" width="18" height="30" rx="8" fill={s.c} />
            <circle cx="0" cy="-46" r="10" fill="#FCD9B6" />
            <path d="M-10 -49a10 10 0 0 1 20 0q-10-6-20 0Z" fill={s.h} />
            <rect x="-8" y="-8" width="6" height="16" rx="3" fill="#334155" /><rect x="2" y="-8" width="6" height="16" rx="3" fill="#334155" />
            <rect x="7" y="-30" width="10" height="13" rx="2" fill="#FDE68A" />
          </g>
        ))}
        <path d="M230 300h100l14 120H216Z" fill="#E2E8F0" opacity=".7" />
      </g>
    </svg>
  );
}

/** Classroom scene used alongside the hero. */
export function ClassroomIllustration({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 320 220" className={className} role="img" aria-label="Illustration of students learning in a classroom">
      <rect width="320" height="220" rx="24" fill="#F0F9FF" />
      <rect x="40" y="26" width="240" height="96" rx="10" fill="#0F766E" stroke="#92400E" strokeWidth="6" />
      <text x="62" y="60" fill="#ECFEFF" fontSize="16" fontFamily="Poppins">a² + b² = c²</text>
      <path d="M62 80q30-18 60 0t60 0" stroke="#FDE68A" strokeWidth="2.5" fill="none" />
      <text x="200" y="100" fill="#ECFEFF" fontSize="13" fontFamily="Inter">ABC</text>
      {[60, 140, 220].map((x, i) => (
        <g key={x}>
          <circle cx={x + 20} cy="150" r="13" fill="#FCD9B6" />
          <path d={`M${x + 7} 147a13 13 0 0 1 26 0q-13-8-26 0Z`} fill={['#1E293B', '#78350F', '#0F172A'][i]} />
          <rect x={x + 5} y="163" width="30" height="24" rx="10" fill={['#38BDF8', '#0284C7', '#22C55E'][i]} />
          <rect x={x - 6} y="184" width="52" height="8" rx="3" fill="#B45309" />
          <rect x={x + 8} y="176" width="22" height="9" rx="2" fill="#fff" />
        </g>
      ))}
    </svg>
  );
}

