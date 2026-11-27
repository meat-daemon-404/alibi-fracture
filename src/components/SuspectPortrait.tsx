import type { SuspectProfile, SuspectStatus } from '../engine/types';

interface SuspectPortraitProps {
  variant: SuspectProfile['portraitVariant'];
  accent: string;
  stress: number;
  status: SuspectStatus;
}

export function SuspectPortrait({ variant, accent, stress, status }: SuspectPortraitProps) {
  const highStress = stress >= 65 || status === 'fractured';
  const locked = status === 'lawyered_up';

  return (
    <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-slate-700/80 bg-slate-950">
      <svg viewBox="0 0 88 88" className="h-full w-full" aria-hidden="true">
        <defs>
          <radialGradient id={`glow-${variant}`} cx="50%" cy="35%" r="65%">
            <stop offset="0%" stopColor={highStress ? '#f43f5e' : accent} stopOpacity="0.3" />
            <stop offset="100%" stopColor="#090c12" stopOpacity="1" />
          </radialGradient>
        </defs>
        <rect width="88" height="88" fill={`url(#glow-${variant})`} />
        <path
          d="M6 16 V6 H16 M72 6 H82 V16 M6 72 V82 H16 M72 82 H82 V72"
          stroke={accent}
          strokeOpacity="0.45"
          strokeWidth="1.2"
          fill="none"
        />

        {variant === 'engineer' && (
          <>
            <path d="M16 86 C18 66, 30 60, 44 60 C58 60, 70 66, 72 86 Z" fill="#1e293b" />
            <path d="M36 60 L44 74 L52 60" fill="#0f172a" stroke="#38bdf8" strokeWidth="1.2" />
            <ellipse cx="44" cy="39" rx="15" ry="18" fill="#cbd5e1" />
            <path d="M29 36 C29 21, 59 20, 59 36 C56 28, 34 27, 29 36 Z" fill="#0f172a" />
            <rect x="33" y="35" width="9" height="6" rx="1.2" fill="none" stroke="#0f172a" strokeWidth="1.7" />
            <rect x="46" y="35" width="9" height="6" rx="1.2" fill="none" stroke="#0f172a" strokeWidth="1.7" />
            <line x1="42" y1="38" x2="46" y2="38" stroke="#0f172a" strokeWidth="1.5" />
          </>
        )}

        {variant === 'intern' && (
          <>
            <path d="M18 86 C20 66, 32 61, 44 61 C56 61, 68 66, 70 86 Z" fill="#1e1b2e" />
            <path d="M25 56 C24 24, 34 18, 44 18 C54 18, 64 24, 63 56 C59 52, 57 44, 57 38 C57 28, 31 28, 31 38 C31 44, 29 52, 25 56 Z" fill="#0f172a" />
            <ellipse cx="44" cy="40" rx="14" ry="16" fill="#e2e8f0" />
            <path d="M30 33 C35 25, 53 25, 58 33 C52 30, 38 30, 30 33 Z" fill="#0f172a" />
            <circle cx="38" cy="39" r="1.8" fill="#0f172a" />
            <circle cx="50" cy="39" r="1.8" fill="#0f172a" />
          </>
        )}

        {variant === 'security' && (
          <>
            <path d="M13 86 C15 65, 29 59, 44 59 C59 59, 73 65, 75 86 Z" fill="#1e293b" />
            <path d="M35 60 L44 72 L53 60" fill="#334155" stroke="#f59e0b" strokeWidth="1.2" />
            <ellipse cx="44" cy="40" rx="16" ry="17" fill="#cbd5e1" />
            <path d="M27 32 C29 20, 59 20, 61 32 Z" fill="#0f172a" />
            <rect x="25" y="30" width="38" height="4" rx="1.5" fill="#1e293b" />
            <circle cx="44" cy="26" r="2.2" fill="#f59e0b" />
            <circle cx="38" cy="40" r="1.8" fill="#0f172a" />
            <circle cx="50" cy="40" r="1.8" fill="#0f172a" />
          </>
        )}

        {variant === 'appraiser' && (
          <>
            <path d="M14 86 C16 64, 30 59, 44 59 C58 59, 72 64, 74 86 Z" fill="#18181b" />
            <path d="M36 60 L44 77 L52 60 Z" fill="#f8fafc" />
            <path d="M42 63 L44 76 L46 63 Z" fill="#be123c" />
            <ellipse cx="44" cy="39" rx="15" ry="18" fill="#d6d3d1" />
            <path d="M29 35 C30 20, 58 20, 59 35 C53 26, 36 26, 29 35 Z" fill="#1c1917" />
            <circle cx="38" cy="39" r="3.8" fill="none" stroke="#f59e0b" strokeWidth="1.3" />
            <circle cx="50" cy="39" r="1.7" fill="#0f172a" />
            <circle cx="38" cy="39" r="1.5" fill="#0f172a" />
          </>
        )}

        {variant === 'restorer' && (
          <>
            <path d="M17 86 C19 65, 31 61, 44 61 C57 61, 69 65, 71 86 Z" fill="#2e1065" />
            <circle cx="56" cy="27" r="6" fill="#0f172a" />
            <path d="M27 42 C27 22, 60 22, 61 42 C56 29, 32 29, 27 42 Z" fill="#0f172a" />
            <ellipse cx="44" cy="40" rx="14" ry="16" fill="#e2e8f0" />
            <circle cx="38" cy="40" r="1.7" fill="#0f172a" />
            <circle cx="50" cy="40" r="1.7" fill="#0f172a" />
          </>
        )}

        {variant === 'electrician' && (
          <>
            <path d="M15 86 C17 65, 30 60, 44 60 C58 60, 71 65, 73 86 Z" fill="#1e293b" />
            <rect x="28" y="68" width="32" height="4" fill="#f59e0b" fillOpacity="0.7" />
            <ellipse cx="44" cy="41" rx="15" ry="16" fill="#cbd5e1" />
            <path d="M26 33 C27 19, 61 19, 62 33 Z" fill="#f59e0b" />
            <rect x="24" y="31" width="40" height="4" rx="2" fill="#d97706" />
            <circle cx="38" cy="41" r="1.8" fill="#0f172a" />
            <circle cx="50" cy="41" r="1.8" fill="#0f172a" />
          </>
        )}

        {variant === 'cooling_tech' && (
          <>
            <path d="M15 86 C17 65, 30 60, 44 60 C58 60, 71 65, 73 86 Z" fill="#172554" />
            <path d="M32 62 L44 76 L56 62" fill="none" stroke="#38bdf8" strokeWidth="1.6" />
            <rect x="52" y="68" width="9" height="6" rx="1.2" fill="#38bdf8" fillOpacity="0.85" />
            <ellipse cx="44" cy="40" rx="14.5" ry="16.5" fill="#cbd5e1" />
            <path d="M28 35 C29 21, 59 21, 60 35 C55 27, 34 27, 28 35 Z" fill="#0f172a" />
            <rect x="29" y="34" width="30" height="8" rx="3" fill="#0284c7" fillOpacity="0.28" stroke="#38bdf8" strokeWidth="1.3" />
            <circle cx="38" cy="39" r="1.7" fill="#0f172a" />
            <circle cx="50" cy="39" r="1.7" fill="#0f172a" />
          </>
        )}

        {variant === 'ops_lead' && (
          <>
            <path d="M14 86 C16 64, 30 59, 44 59 C58 59, 72 64, 74 86 Z" fill="#0f172a" />
            <path d="M36 60 L44 74 L52 60" fill="#1e293b" stroke="#38bdf8" strokeWidth="1.3" />
            <ellipse cx="44" cy="40" rx="15" ry="17" fill="#d1d5db" />
            <path d="M28 34 C29 20, 59 20, 60 34 C54 27, 34 27, 28 34 Z" fill="#1e293b" />
            <path d="M27 39 C24 39, 24 47, 29 47" fill="none" stroke="#38bdf8" strokeWidth="2.2" />
            <path d="M29 47 Q34 52 40 51" fill="none" stroke="#38bdf8" strokeWidth="1.4" />
            <circle cx="38" cy="40" r="1.8" fill="#0f172a" />
            <circle cx="50" cy="40" r="1.8" fill="#0f172a" />
          </>
        )}

        {variant === 'ai_researcher' && (
          <>
            <path d="M16 86 C18 65, 30 60, 44 60 C58 60, 70 65, 72 86 Z" fill="#18181b" />
            <rect x="35" y="57" width="18" height="10" rx="3" fill="#27272a" stroke="#f43f5e" strokeWidth="1" />
            <ellipse cx="44" cy="39" rx="14.5" ry="17.5" fill="#e2e8f0" />
            <path d="M28 37 C28 19, 60 19, 60 37 C56 26, 36 25, 28 37 Z" fill="#09090b" />
            <circle cx="38" cy="39" r="4.2" fill="none" stroke="#64748b" strokeWidth="1.4" />
            <circle cx="50" cy="39" r="4.2" fill="none" stroke="#64748b" strokeWidth="1.4" />
            <line x1="42.2" y1="39" x2="45.8" y2="39" stroke="#64748b" strokeWidth="1.4" />
            <circle cx="38" cy="39" r="1.5" fill="#0f172a" />
            <circle cx="50" cy="39" r="1.5" fill="#0f172a" />
          </>
        )}

        {highStress ? (
          <>
            <line x1="34" y1="34" x2="41" y2="36" stroke="#0f172a" strokeWidth="1.6" />
            <line x1="54" y1="34" x2="47" y2="36" stroke="#0f172a" strokeWidth="1.6" />
            <path d="M39 50 Q44 47 49 50" stroke="#9f1239" strokeWidth="1.8" fill="none" />
            <path d="M58 34 C58 34, 61 38, 58 41 C55 38, 58 34, 58 34 Z" fill="#38bdf8" />
          </>
        ) : (
          <path d="M39 49 Q44 51 49 49" stroke="#334155" strokeWidth="1.6" fill="none" />
        )}

        {locked && (
          <g>
            <rect width="88" height="88" fill="rgba(15, 23, 42, 0.72)" />
            <text x="44" y="48" textAnchor="middle" fill="#f43f5e" fontSize="11" fontWeight="bold" fontFamily="monospace">
              LAWYER
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}
