import type { SuspectId, SuspectStatus } from '../engine/types';

interface SuspectPortraitProps {
  suspectId: SuspectId;
  stress: number;
  status: SuspectStatus;
}

export function SuspectPortrait({ suspectId, stress, status }: SuspectPortraitProps) {
  const highStress = stress >= 65 || status === 'fractured';
  const locked = status === 'lawyered_up';

  const accent =
    suspectId === 'chen_mo' ? '#38bdf8' : suspectId === 'lin_zhiwei' ? '#f43f5e' : '#f59e0b';

  return (
    <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-slate-700/80 bg-slate-950">
      <svg viewBox="0 0 88 88" className="h-full w-full" aria-hidden="true">
        <defs>
          <radialGradient id={`glow-${suspectId}`} cx="50%" cy="35%" r="65%">
            <stop offset="0%" stopColor={highStress ? '#f43f5e' : accent} stopOpacity="0.28" />
            <stop offset="100%" stopColor="#090c12" stopOpacity="1" />
          </radialGradient>
        </defs>
        <rect width="88" height="88" fill={`url(#glow-${suspectId})`} />

        {/* Subtle dossier crosshair */}
        <path d="M6 16 V6 H16 M72 6 H82 V16 M6 72 V82 H16 M72 82 H82 V72" stroke={accent} strokeOpacity="0.4" strokeWidth="1.2" fill="none" />

        {/* Shoulders / attire */}
        {suspectId === 'chen_mo' && (
          <>
            <path d="M16 86 C18 66, 30 60, 44 60 C58 60, 70 66, 72 86 Z" fill="#1e293b" />
            <path d="M36 60 L44 74 L52 60" fill="#0f172a" stroke="#38bdf8" strokeWidth="1.2" />
            {/* Head */}
            <ellipse cx="44" cy="39" rx="15" ry="18" fill="#cbd5e1" />
            {/* Short sharp hair */}
            <path d="M29 36 C29 21, 59 20, 59 36 C56 28, 34 27, 29 36 Z" fill="#0f172a" />
            {/* Rectangular glasses */}
            <rect x="33" y="35" width="9" height="6" rx="1.2" fill="none" stroke="#0f172a" strokeWidth="1.7" />
            <rect x="46" y="35" width="9" height="6" rx="1.2" fill="none" stroke="#0f172a" strokeWidth="1.7" />
            <line x1="42" y1="38" x2="46" y2="38" stroke="#0f172a" strokeWidth="1.5" />
          </>
        )}

        {suspectId === 'lin_zhiwei' && (
          <>
            <path d="M18 86 C20 66, 32 61, 44 61 C56 61, 68 66, 70 86 Z" fill="#1e1b2e" />
            {/* Bob hair silhouette */}
            <path d="M25 56 C24 24, 34 18, 44 18 C54 18, 64 24, 63 56 C59 52, 57 44, 57 38 C57 28, 31 28, 31 38 C31 44, 29 52, 25 56 Z" fill="#0f172a" />
            {/* Face */}
            <ellipse cx="44" cy="40" rx="14" ry="16" fill="#e2e8f0" />
            {/* Bangs */}
            <path d="M30 33 C35 25, 53 25, 58 33 C52 30, 38 30, 30 33 Z" fill="#0f172a" />
            {/* Eyes */}
            <circle cx="38" cy="39" r="1.8" fill="#0f172a" />
            <circle cx="50" cy="39" r="1.8" fill="#0f172a" />
          </>
        )}

        {suspectId === 'zhou_quan' && (
          <>
            <path d="M13 86 C15 65, 29 59, 44 59 C59 59, 73 65, 75 86 Z" fill="#1e293b" />
            {/* Security collar badges */}
            <path d="M35 60 L44 72 L53 60" fill="#334155" stroke="#f59e0b" strokeWidth="1.2" />
            <ellipse cx="44" cy="40" rx="16" ry="17" fill="#cbd5e1" />
            {/* Security cap */}
            <path d="M27 32 C29 20, 59 20, 61 32 Z" fill="#0f172a" />
            <rect x="25" y="30" width="38" height="4" rx="1.5" fill="#1e293b" />
            <circle cx="44" cy="26" r="2.2" fill="#f59e0b" />
            {/* Eyes */}
            <circle cx="38" cy="40" r="1.8" fill="#0f172a" />
            <circle cx="50" cy="40" r="1.8" fill="#0f172a" />
          </>
        )}

        {/* Dynamic eyebrows & mouth reacting to stress */}
        {highStress ? (
          <>
            <line x1="34" y1="34" x2="41" y2="36" stroke="#0f172a" strokeWidth="1.6" />
            <line x1="54" y1="34" x2="47" y2="36" stroke="#0f172a" strokeWidth="1.6" />
            <path d="M39 50 Q44 47 49 50" stroke="#9f1239" strokeWidth="1.8" fill="none" />
            {/* Sweat drop */}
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
