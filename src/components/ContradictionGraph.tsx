import type { CaseBlueprint, PinnedQuote, SuspectMetrics, SuspectStatus } from '../engine/types';

interface ContradictionGraphProps {
  caseData: CaseBlueprint;
  activeSuspectId: string;
  metricsBySuspect: Record<string, SuspectMetrics>;
  statusBySuspect: Record<string, SuspectStatus>;
  unlockedEvidenceIds: string[];
  pinnedQuotes: PinnedQuote[];
  onSelectSuspect: (suspectId: string) => void;
  onArmQuote: (quoteId: string) => void;
}

const SUSPECT_POSITIONS: Array<{ x: number; y: number }> = [
  { x: 130, y: 74 },
  { x: 380, y: 74 },
  { x: 630, y: 74 },
];

export function ContradictionGraph({
  caseData,
  activeSuspectId,
  metricsBySuspect,
  statusBySuspect,
  unlockedEvidenceIds,
  pinnedQuotes,
  onSelectSuspect,
  onArmQuote,
}: ContradictionGraphProps) {
  const posBySuspect = Object.fromEntries(
    caseData.suspects.map((s, idx) => [s.id, SUSPECT_POSITIONS[idx] ?? { x: 130 + idx * 240, y: 74 }]),
  );

  const unlockedEvidence = caseData.evidenceCatalog.filter((e) => unlockedEvidenceIds.includes(e.id));

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-[#070a10] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="font-semibold text-amber-300">刑侦红线矛盾图谱（点击嫌疑人切换席位 · 点击红线供词一键装配对质）</div>
        <div className="flex items-center gap-3 font-mono text-[10px] text-slate-400">
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2 w-4 border-t-2 border-dashed border-rose-500" />
            跨席矛盾供词
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2 w-4 border-t-2 border-sky-400/70" />
            已解锁物证
          </span>
        </div>
      </div>

      <svg viewBox="0 0 760 330" className="h-[310px] w-full rounded-lg border border-slate-800/80 bg-[#05070c]">
        <defs>
          <marker id="arrow-crimson" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#f43f5e" />
          </marker>
        </defs>

        {/* Cross-suspect contradiction red strings */}
        {pinnedQuotes.map((quote, idx) => {
          const from = posBySuspect[quote.suspectId];
          const to = quote.contradictsSuspect ? posBySuspect[quote.contradictsSuspect] : null;
          if (!from || !to) return null;
          const midX = (from.x + to.x) / 2;
          const arcY = 148 + (idx % 3) * 28;
          return (
            <g key={quote.id} className="cursor-pointer" onClick={() => onArmQuote(quote.id)}>
              <path
                d={`M ${from.x} ${from.y + 34} Q ${midX} ${arcY} ${to.x} ${to.y + 34}`}
                fill="none"
                stroke="#f43f5e"
                strokeWidth="2.4"
                strokeDasharray="6 4"
                markerEnd="url(#arrow-crimson)"
              />
              <rect
                x={midX - 96}
                y={arcY - 16}
                width="192"
                height="24"
                rx="6"
                fill="#1f1018"
                stroke="#f43f5e"
                strokeOpacity="0.8"
              />
              <text x={midX} y={arcY} textAnchor="middle" fill="#fecdd3" fontSize="10.5" fontWeight="600">
                ⚡ {quote.suspectName}供词：{quote.text.slice(0, 12)}…
              </text>
            </g>
          );
        })}

        {/* Suspect Nodes */}
        {caseData.suspects.map((s) => {
          const pos = posBySuspect[s.id];
          const m = metricsBySuspect[s.id];
          const st = statusBySuspect[s.id];
          const selected = s.id === activeSuspectId;
          const stroke =
            st === 'lawyered_up' ? '#64748b' : st === 'fractured' ? '#f43f5e' : selected ? '#f59e0b' : s.avatarAccent;

          return (
            <g key={s.id} className="cursor-pointer" onClick={() => onSelectSuspect(s.id)}>
              <rect
                x={pos.x - 86}
                y={pos.y - 34}
                width="172"
                height="68"
                rx="12"
                fill={selected ? '#181f2e' : '#0f1623'}
                stroke={stroke}
                strokeWidth={selected ? 2.5 : 1.5}
              />
              <text x={pos.x - 72} y={pos.y - 10} fill="#f8fafc" fontSize="14" fontWeight="700">
                {s.name}
              </text>
              <text x={pos.x + 72} y={pos.y - 10} textAnchor="end" fill={stroke} fontSize="11" fontFamily="monospace" fontWeight="700">
                {st === 'lawyered_up' ? 'LOCKED' : `${m?.bpm ?? 72} BPM`}
              </text>
              <text x={pos.x - 72} y={pos.y + 8} fill="#94a3b8" fontSize="10.5">
                {s.role}
              </text>
              <text x={pos.x - 72} y={pos.y + 24} fill="#cbd5e1" fontSize="10" fontFamily="monospace">
                压力:{m?.stress ?? 0} · 信任:{m?.trust ?? 0} · 隔离:{s.isolatedKnowledgeIds.join('/')}
              </text>
            </g>
          );
        })}

        {/* Bottom Evidence Shelf inside Graph */}
        <line x1="28" y1="226" x2="732" y2="226" stroke="#1e293b" strokeWidth="1" />
        <text x="32" y="246" fill="#38bdf8" fontSize="11" fontWeight="700" fontFamily="monospace">
          UNLOCKED EVIDENCE NODES ({unlockedEvidence.length}/{caseData.evidenceCatalog.length})
        </text>
        {unlockedEvidence.slice(0, 7).map((ev, idx) => {
          const x = 32 + idx * 100;
          return (
            <g key={ev.id}>
              <rect x={x} y="258" width="92" height="54" rx="8" fill="#0d1726" stroke="#38bdf8" strokeOpacity="0.45" />
              <text x={x + 8} y="276" fill="#7dd3fc" fontSize="10" fontFamily="monospace" fontWeight="700">
                {ev.code}
              </text>
              <text x={x + 8} y="294" fill="#e2e8f0" fontSize="9.5">
                {ev.title.slice(0, 7)}
              </text>
              <text x={x + 8} y="306" fill="#94a3b8" fontSize="9">
                {ev.title.slice(7, 14)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
