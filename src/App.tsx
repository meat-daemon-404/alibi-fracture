import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Cpu,
  Download,
  FileSearch,
  Gavel,
  HeartHandshake,
  Lock,
  Pin,
  RotateCcw,
  Send,
  Settings,
  ShieldAlert,
  Sparkles,
  Swords,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { CASE_META, EVIDENCE_CATALOG, EVIDENCE_MAP, SUSPECTS, SUSPECT_MAP, TRUTH_GRAPH } from './engine/case-data';
import { evaluateVerdict, executeInterrogation } from './engine/interrogation-engine';
import { downloadVerdictPoster } from './engine/poster';
import { playPulseTone } from './engine/sound';
import type {
  DialogueEntry,
  InterrogationStance,
  LLMConfig,
  PinnedQuote,
  StateDeltaLog,
  SuspectId,
  SuspectMetrics,
  SuspectStatus,
  VerdictEvaluation,
  VerdictSubmission,
} from './engine/types';
import { EcgMonitor } from './components/EcgMonitor';
import { ModalDialog } from './components/ModalDialog';
import { SuspectPortrait } from './components/SuspectPortrait';

const INITIAL_METRICS: Record<SuspectId, SuspectMetrics> = {
  chen_mo: { ...SUSPECT_MAP.chen_mo.initialMetrics },
  lin_zhiwei: { ...SUSPECT_MAP.lin_zhiwei.initialMetrics },
  zhou_quan: { ...SUSPECT_MAP.zhou_quan.initialMetrics },
};

const INITIAL_STATUS: Record<SuspectId, SuspectStatus> = {
  chen_mo: 'active',
  lin_zhiwei: 'active',
  zhou_quan: 'active',
};

const INITIAL_EVIDENCE_IDS = EVIDENCE_CATALOG.filter((e) => e.unlockedByDefault).map((e) => e.id);

function createInitialDialogues(): DialogueEntry[] {
  return SUSPECTS.map((s) => ({
    id: `init-${s.id}`,
    turn: 0,
    suspectId: s.id,
    speaker: 'suspect',
    text: s.openingLine,
    metricsSnapshot: { ...s.initialMetrics },
  }));
}

const STANCE_CONFIG: Array<{
  id: InterrogationStance;
  label: string;
  desc: string;
  colorClass: string;
  icon: typeof HeartHandshake;
}> = [
  {
    id: 'empathy',
    label: '温和共情',
    desc: '提升信任 · 缓解防御',
    colorClass: 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300',
    icon: HeartHandshake,
  },
  {
    id: 'pressure',
    label: '逻辑施压',
    desc: '拉高压力 · 追查破绽',
    colorClass: 'border-amber-500/50 bg-amber-500/15 text-amber-300',
    icon: Zap,
  },
  {
    id: 'ambush',
    label: '突袭质证',
    desc: '极限压迫 · 慎防律师熔断',
    colorClass: 'border-rose-500/50 bg-rose-500/15 text-rose-300',
    icon: Swords,
  },
];

export default function App() {
  const [activeSuspectId, setActiveSuspectId] = useState<SuspectId>('zhou_quan');
  const [metricsBySuspect, setMetricsBySuspect] = useState<Record<SuspectId, SuspectMetrics>>(INITIAL_METRICS);
  const [statusBySuspect, setStatusBySuspect] = useState<Record<SuspectId, SuspectStatus>>(INITIAL_STATUS);
  const [dialogues, setDialogues] = useState<DialogueEntry[]>(createInitialDialogues);
  const [unlockedEvidenceIds, setUnlockedEvidenceIds] = useState<string[]>(INITIAL_EVIDENCE_IDS);
  const [pinnedQuotes, setPinnedQuotes] = useState<PinnedQuote[]>([]);
  const [revealedFractureKeys, setRevealedFractureKeys] = useState<string[]>([]);
  const [deltaLogs, setDeltaLogs] = useState<StateDeltaLog[]>([]);

  const [turn, setTurn] = useState(0);
  const [stance, setStance] = useState<InterrogationStance>('pressure');
  const [inputText, setInputText] = useState('');
  const [armedEvidenceId, setArmedEvidenceId] = useState<string | null>(null);
  const [armedQuoteId, setArmedQuoteId] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [muted, setMuted] = useState(false);
  const [spikeKey, setSpikeKey] = useState(0);
  const [joltActive, setJoltActive] = useState(false);

  // Modals
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [verdictOpen, setVerdictOpen] = useState(false);

  // Verdict form & evaluation
  const [verdictForm, setVerdictForm] = useState<VerdictSubmission>({
    culpritId: 'lin_zhiwei',
    hidingSpot: 'thermos_liner',
    accompliceId: 'zhou_quan',
  });
  const [verdictResult, setVerdictResult] = useState<VerdictEvaluation | null>(null);

  // Live LLM config (BYOK stored in sessionStorage only) & server health
  const [serverLlmAvailable, setServerLlmAvailable] = useState(false);
  const [llmConfig, setLlmConfig] = useState<LLMConfig>(() => {
    try {
      const saved = sessionStorage.getItem('af_llm_config');
      if (saved) return JSON.parse(saved) as LLMConfig;
    } catch {
      // ignore storage errors
    }
    return {
      enabled: false,
      baseUrl: 'https://api-inference.modelscope.cn/v1',
      apiKey: '',
      model: 'Qwen/Qwen2.5-72B-Instruct',
    };
  });

  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { serverLlmAvailable?: boolean } | null) => {
        if (data?.serverLlmAvailable) setServerLlmAvailable(true);
      })
      .catch(() => {
        // Static mode without Node proxy is completely normal
      });
  }, []);

  const activeSuspect = SUSPECT_MAP[activeSuspectId];
  const activeMetrics = metricsBySuspect[activeSuspectId];
  const activeStatus = statusBySuspect[activeSuspectId];

  const activeTranscript = useMemo(
    () => dialogues.filter((d) => d.suspectId === activeSuspectId),
    [dialogues, activeSuspectId],
  );

  const turnsLeft = Math.max(0, CASE_META.maxTurns - turn);
  const lawyeredCount = useMemo(
    () => Object.values(statusBySuspect).filter((s) => s === 'lawyered_up').length,
    [statusBySuspect],
  );

  const armedQuote = useMemo(
    () => pinnedQuotes.find((q) => q.id === armedQuoteId) ?? null,
    [pinnedQuotes, armedQuoteId],
  );

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeTranscript.length, activeSuspectId]);

  const saveLlmConfig = (next: LLMConfig) => {
    setLlmConfig(next);
    try {
      sessionStorage.setItem('af_llm_config', JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const resetCase = () => {
    setActiveSuspectId('zhou_quan');
    setMetricsBySuspect({
      chen_mo: { ...SUSPECT_MAP.chen_mo.initialMetrics },
      lin_zhiwei: { ...SUSPECT_MAP.lin_zhiwei.initialMetrics },
      zhou_quan: { ...SUSPECT_MAP.zhou_quan.initialMetrics },
    });
    setStatusBySuspect({ ...INITIAL_STATUS });
    setDialogues(createInitialDialogues());
    setUnlockedEvidenceIds([...INITIAL_EVIDENCE_IDS]);
    setPinnedQuotes([]);
    setRevealedFractureKeys([]);
    setDeltaLogs([]);
    setTurn(0);
    setArmedEvidenceId(null);
    setArmedQuoteId(null);
    setInputText('');
    setVerdictResult(null);
    setVerdictOpen(false);
  };

  const handlePinQuote = (entry: DialogueEntry) => {
    if (!entry.pinnableQuote) return;
    const exists = pinnedQuotes.some(
      (q) => q.claimTag === entry.pinnableQuote?.claimTag && q.suspectId === entry.suspectId,
    );
    if (exists) return;

    const newPin: PinnedQuote = {
      id: `pin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      suspectId: entry.suspectId,
      suspectName: SUSPECT_MAP[entry.suspectId].name,
      text: entry.pinnableQuote.excerpt,
      claimTag: entry.pinnableQuote.claimTag,
      contradictsSuspect: entry.pinnableQuote.contradictsSuspect,
      turnNumber: entry.turn,
    };
    setPinnedQuotes((prev) => [newPin, ...prev]);
    playPulseTone('evidence', muted);
  };

  const handleSend = async (overrideMessage?: string, overrideStance?: InterrogationStance) => {
    const finalMessage = (overrideMessage ?? inputText).trim();
    const finalStance = overrideStance ?? stance;
    if (isSending) return;
    if (turnsLeft <= 0) {
      setVerdictOpen(true);
      return;
    }

    const composedMessage =
      finalMessage ||
      (armedQuote
        ? `请解释一下，${armedQuote.suspectName}刚才明确供称：“${armedQuote.text}”，这和你的说法完全矛盾！`
        : armedEvidenceId
          ? `你看看这份证物【${EVIDENCE_MAP[armedEvidenceId]?.title}】，现在还想继续隐瞒吗？`
          : '');

    if (!composedMessage) return;

    const nextTurn = turn + 1;
    const currentEvidence = armedEvidenceId ?? undefined;
    const currentQuote = armedQuote && armedQuote.suspectId !== activeSuspectId ? armedQuote : undefined;

    setIsSending(true);
    setInputText('');
    setArmedEvidenceId(null);
    setArmedQuoteId(null);
    playPulseTone(currentEvidence || currentQuote ? 'evidence' : 'send', muted);

    const detectiveEntry: DialogueEntry = {
      id: `det-${nextTurn}-${Date.now()}`,
      turn: nextTurn,
      suspectId: activeSuspectId,
      speaker: 'detective',
      text: composedMessage,
      stance: finalStance,
      attachedEvidenceId: currentEvidence,
      attachedQuoteId: currentQuote?.id,
    };

    const nextHistory = [...dialogues, detectiveEntry];
    setDialogues(nextHistory);
    setTurn(nextTurn);

    const beforeMetrics = { ...activeMetrics };

    const result = await executeInterrogation({
      suspectId: activeSuspectId,
      message: composedMessage,
      stance: finalStance,
      evidenceId: currentEvidence,
      pinnedQuote: currentQuote,
      currentMetrics: beforeMetrics,
      currentStatus: activeStatus,
      unlockedEvidenceIds,
      revealedFractureKeys,
      history: nextHistory,
      turn: nextTurn,
      llmConfig,
      serverLlmAvailable,
    });

    setMetricsBySuspect((prev) => ({ ...prev, [activeSuspectId]: result.metricsAfter }));
    setStatusBySuspect((prev) => ({ ...prev, [activeSuspectId]: result.statusAfter }));

    if (result.unlockedEvidenceIds.length > 0) {
      setUnlockedEvidenceIds((prev) => Array.from(new Set([...prev, ...result.unlockedEvidenceIds])));
    }
    if (result.fractureKey) {
      setRevealedFractureKeys((prev) => Array.from(new Set([...prev, result.fractureKey!])));
    }

    const appendedEntries: DialogueEntry[] = [];
    if (result.fractureTriggered && result.fractureHeadline) {
      playPulseTone('fracture', muted);
      setSpikeKey((k) => k + 1);
      setJoltActive(true);
      window.setTimeout(() => setJoltActive(false), 400);
      appendedEntries.push({
        id: `sys-frac-${nextTurn}-${Date.now()}`,
        turn: nextTurn,
        suspectId: activeSuspectId,
        speaker: 'system',
        text: result.fractureHeadline,
        isFracture: true,
      });
    } else if (result.lawyerTriggered) {
      playPulseTone('lawyer', muted);
      setSpikeKey((k) => k + 1);
      appendedEntries.push({
        id: `sys-law-${nextTurn}-${Date.now()}`,
        turn: nextTurn,
        suspectId: activeSuspectId,
        speaker: 'system',
        text: `${activeSuspect.name} 触发律师熔断红线，已拒绝继续配合审讯！`,
        isLawyerWalkout: true,
      });
    }

    appendedEntries.push({
      id: `susp-${nextTurn}-${Date.now()}`,
      turn: nextTurn,
      suspectId: activeSuspectId,
      speaker: 'suspect',
      text: result.reply,
      pinnableQuote: result.pinnableQuote,
      metricsSnapshot: result.metricsAfter,
      bpmSpike: result.metricsAfter.bpm - beforeMetrics.bpm >= 14,
    });

    setDialogues((prev) => [...prev, ...appendedEntries]);

    setDeltaLogs((prev) => [
      {
        id: `log-${nextTurn}-${Date.now()}`,
        turn: nextTurn,
        suspectId: activeSuspectId,
        suspectName: activeSuspect.name,
        stance: finalStance,
        triggerType: currentQuote ? 'cross_examine' : currentEvidence ? 'evidence' : 'question',
        triggerLabel: currentQuote
          ? `交叉对质(${currentQuote.suspectName}供词)`
          : currentEvidence
            ? `证物拍脸(${EVIDENCE_MAP[currentEvidence]?.code})`
            : '自由盘问',
        before: beforeMetrics,
        after: result.metricsAfter,
        fractureTriggered: result.fractureTriggered,
        lawyerTriggered: result.lawyerTriggered,
        unlockedEvidenceIds: result.unlockedEvidenceIds,
        guardrailNote: result.guardrailNote,
        engineUsed: result.engineUsed,
      },
      ...prev,
    ]);

    setIsSending(false);
  };

  const handleSubmitVerdict = () => {
    const res = evaluateVerdict(verdictForm, {
      fracturesFound: revealedFractureKeys.length,
      evidenceUnlocked: unlockedEvidenceIds.length,
      lawyeredCount,
      turnsUsed: turn,
    });
    setVerdictResult(res);
    playPulseTone(res.grade === 'S' || res.grade === 'A' ? 'fracture' : 'evidence', muted);
  };

  const activeEngineBadge = llmConfig.enabled && llmConfig.apiKey.trim()
    ? `BYOK LLM · ${llmConfig.model}`
    : serverLlmAvailable
      ? '魔搭服务端实时 LLM'
      : '离线状态机引擎（零 Key 即玩）';

  const dangerNearLawyer =
    activeStatus !== 'lawyered_up' &&
    activeMetrics.stress >= activeSuspect.lawyerThreshold.minStress - 14 &&
    activeMetrics.trust <= activeSuspect.lawyerThreshold.maxTrust + 12;

  return (
    <div className={`forensic-grid flex min-h-screen flex-col ${joltActive ? 'spike-shake' : ''}`}>
      {/* Top Forensic Command Header */}
      <header className="sticky top-0 z-20 border-b border-slate-800/90 bg-[#090c12]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-400">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-wide text-slate-100">
                  证词裂隙 · AI 嫌疑人审讯局
                </h1>
                <span className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-amber-400">
                  {CASE_META.caseNumber}
                </span>
              </div>
              <p className="text-xs text-slate-400">{CASE_META.title}</p>
            </div>
          </div>

          {/* Live HUD telemetry */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="flex items-center gap-3 rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-1.5 font-mono">
              <span className="text-slate-400">
                行动点 <strong className={turnsLeft <= 3 ? 'text-rose-400' : 'text-amber-300'}>{turnsLeft}</strong>/{CASE_META.maxTurns}
              </span>
              <span className="text-slate-700">|</span>
              <span className="text-slate-400">
                证物 <strong className="text-sky-300">{unlockedEvidenceIds.length}</strong>/{EVIDENCE_CATALOG.length}
              </span>
              <span className="text-slate-700">|</span>
              <span className="text-slate-400">
                裂隙 <strong className="text-rose-400">{revealedFractureKeys.length}</strong>
              </span>
            </div>

            <button
              type="button"
              onClick={() => setInspectorOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 font-medium text-sky-300 transition-colors hover:bg-sky-500/20"
            >
              <Cpu className="h-3.5 w-3.5" />
              Agent 观测器
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-slate-300 transition-colors hover:border-slate-500 hover:text-white"
              title="配置实时大模型 API 或切换模式"
            >
              <Settings className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{activeEngineBadge}</span>
            </button>

            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? '开启音效' : '静音'}
              className="rounded-lg border border-slate-700 bg-slate-900 p-1.5 text-slate-300 transition-colors hover:border-slate-500 hover:text-white"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => setVerdictOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-1.5 font-semibold text-slate-950 transition-colors hover:bg-amber-400"
            >
              <Gavel className="h-3.5 w-3.5" />
              结案指认
            </button>
          </div>
        </div>
      </header>

      {/* Main 3-Column Interrogation Bureau */}
      <main className="mx-auto grid w-full max-w-[1440px] flex-1 grid-cols-1 gap-4 p-4 lg:grid-cols-12">
        {/* LEFT COLUMN: Suspects & Evidence Locker */}
        <aside className="flex flex-col gap-4 lg:col-span-3">
          {/* Suspect Room Switcher */}
          <section className="rounded-2xl border border-slate-800 bg-[#101622]/90 p-3.5">
            <div className="mb-2.5 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                审讯室席位（独立记忆隔离）
              </h2>
              <button
                type="button"
                onClick={resetCase}
                className="inline-flex items-center gap-1 text-[11px] text-slate-400 transition-colors hover:text-amber-300"
              >
                <RotateCcw className="h-3 w-3" />
                重开
              </button>
            </div>
            <div className="flex flex-col gap-2">
              {SUSPECTS.map((s) => {
                const m = metricsBySuspect[s.id];
                const st = statusBySuspect[s.id];
                const isSelected = s.id === activeSuspectId;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setActiveSuspectId(s.id)}
                    className={`group flex flex-col gap-1.5 rounded-xl border p-2.5 text-left transition-colors ${
                      isSelected
                        ? 'border-amber-500/70 bg-amber-500/10'
                        : 'border-slate-800 bg-slate-900/60 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span
                          className="inline-block h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: s.avatarAccent }}
                        />
                        <span className="text-sm font-bold text-slate-100">{s.name}</span>
                        <span className="text-[11px] text-slate-400">{s.role}</span>
                      </div>
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                          st === 'lawyered_up'
                            ? 'bg-slate-800 text-slate-400'
                            : st === 'fractured'
                              ? 'bg-rose-500/20 text-rose-300'
                              : 'bg-emerald-500/15 text-emerald-300'
                        }`}
                      >
                        {st === 'lawyered_up' ? '已熔断' : st === 'fractured' ? '有裂隙' : `${m.bpm} BPM`}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${m.stress}%`,
                          backgroundColor: m.stress >= 70 ? '#f43f5e' : m.stress >= 45 ? '#f59e0b' : '#10b981',
                        }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Evidence Locker */}
          <section className="flex flex-1 flex-col rounded-2xl border border-slate-800 bg-[#101622]/90 p-3.5">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <FileSearch className="h-3.5 w-3.5 text-sky-400" />
                物证卷宗（点击装配拍脸）
              </h2>
              <span className="font-mono text-[11px] text-sky-400">
                {unlockedEvidenceIds.length}/{EVIDENCE_CATALOG.length}
              </span>
            </div>
            <div className="flex flex-col gap-2 overflow-y-auto pr-1">
              {EVIDENCE_CATALOG.map((ev) => {
                const unlocked = unlockedEvidenceIds.includes(ev.id);
                const armed = armedEvidenceId === ev.id;
                if (!unlocked) {
                  return (
                    <div
                      key={ev.id}
                      className="flex items-center gap-2 rounded-xl border border-dashed border-slate-800 bg-slate-950/40 px-3 py-2 text-xs text-slate-500"
                    >
                      <Lock className="h-3.5 w-3.5 shrink-0" />
                      <div>
                        <div className="font-mono text-[11px]">{ev.code} · 待解锁隐藏证物</div>
                        <div className="text-[11px] text-slate-600">{ev.sourceHint}</div>
                      </div>
                    </div>
                  );
                }
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => {
                      setArmedEvidenceId(armed ? null : ev.id);
                      if (!armed) setArmedQuoteId(null);
                    }}
                    className={`rounded-xl border p-2.5 text-left transition-colors ${
                      armed
                        ? 'border-sky-400 bg-sky-500/15 ring-1 ring-sky-400/50'
                        : 'border-slate-800 bg-slate-900/70 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold text-sky-300">{ev.code}</span>
                      {armed && (
                        <span className="rounded bg-sky-500 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
                          已装配
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-xs font-semibold text-slate-100">{ev.title}</div>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{ev.summary}</p>
                  </button>
                );
              })}
            </div>
          </section>
        </aside>

        {/* CENTER COLUMN: Active Interrogation Stage */}
        <section className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-[#101622]/90 p-4 lg:col-span-6">
          {/* Active Suspect Telemetry Header */}
          <div className="grid grid-cols-1 gap-3 border-b border-slate-800 pb-3.5 sm:grid-cols-12">
            <div className="flex items-start gap-3 sm:col-span-7">
              <SuspectPortrait
                suspectId={activeSuspectId}
                stress={activeMetrics.stress}
                status={activeStatus}
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold text-slate-100">{activeSuspect.name}</h2>
                  <span className="font-mono text-[11px] text-slate-400">
                    {activeSuspect.badgeCode} · {activeSuspect.role}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">
                  <strong className="text-amber-300">公开口供：</strong>
                  {activeSuspect.publicAlibi}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">{activeSuspect.demeanor}</p>
              </div>
            </div>

            <div className="sm:col-span-5">
              <EcgMonitor
                bpm={activeMetrics.bpm}
                stress={activeMetrics.stress}
                status={activeStatus}
                spikeKey={spikeKey}
              />
            </div>
          </div>

          {/* 3-Metric Psychometric Bars */}
          <div className="grid grid-cols-3 gap-2.5">
            {[
              { label: '冷静度 Calm', val: activeMetrics.calm, color: '#38bdf8' },
              { label: '信任度 Trust', val: activeMetrics.trust, color: '#10b981' },
              {
                label: '谎言压力 Stress',
                val: activeMetrics.stress,
                color: activeMetrics.stress >= 70 ? '#f43f5e' : '#f59e0b',
              },
            ].map((bar) => (
              <div key={bar.label} className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">{bar.label}</span>
                  <span className="font-mono font-bold text-slate-100 tabular-nums">{bar.val}</span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${bar.val}%`, backgroundColor: bar.color }}
                  />
                </div>
              </div>
            ))}
          </div>

          {dangerNearLawyer && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-500/50 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>
                <strong>律师熔断预警：</strong>
                {activeSuspect.name} 压力已逼近红线且信任度极低！若继续无硬证强压将触发沉默权锁死，建议切「温和共情」或甩出致命物证/供词！
              </span>
            </div>
          )}

          {/* Transcript Stream */}
          <div className="flex min-h-[300px] flex-1 flex-col gap-3 overflow-y-auto rounded-xl border border-slate-800/80 bg-[#080b10] p-3.5 max-h-[430px]">
            {activeTranscript.map((entry) => {
              if (entry.speaker === 'system') {
                return (
                  <div
                    key={entry.id}
                    className={`fracture-banner rounded-xl px-3.5 py-2.5 text-xs font-semibold ${
                      entry.isLawyerWalkout
                        ? 'border-slate-500 bg-slate-800/70 text-rose-300'
                        : 'bg-rose-500/15 text-rose-200'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      {entry.isLawyerWalkout ? (
                        <ShieldAlert className="h-4 w-4 shrink-0 text-rose-400" />
                      ) : (
                        <Sparkles className="h-4 w-4 shrink-0 text-amber-400" />
                      )}
                      <span>
                        {entry.isFracture ? '💥 证词裂隙 FRACTURE // ' : '⚖️ 审讯中断 // '}
                        {entry.text}
                      </span>
                    </div>
                  </div>
                );
              }

              const isDet = entry.speaker === 'detective';
              const alreadyPinned = Boolean(
                entry.pinnableQuote &&
                  pinnedQuotes.some(
                    (q) => q.claimTag === entry.pinnableQuote?.claimTag && q.suspectId === entry.suspectId,
                  ),
              );

              return (
                <div key={entry.id} className={`flex flex-col ${isDet ? 'items-end' : 'items-start'}`}>
                  <div
                    className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                      isDet
                        ? 'border border-amber-500/40 bg-amber-500/10 text-amber-50'
                        : 'border border-slate-700/80 bg-slate-900/95 text-slate-100'
                    }`}
                  >
                    <div className="mb-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                      <span className="font-semibold text-slate-300">
                        {isDet ? '警探（你）' : activeSuspect.name}
                      </span>
                      {entry.turn > 0 && <span className="font-mono">T{entry.turn}</span>}
                      {entry.attachedEvidenceId && (
                        <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] text-sky-300">
                          甩出证物：{EVIDENCE_MAP[entry.attachedEvidenceId]?.code}
                        </span>
                      )}
                      {entry.attachedQuoteId && (
                        <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] text-rose-300">
                          ⚡ 跨席供词对质
                        </span>
                      )}
                      {entry.bpmSpike && (
                        <span className="rounded bg-rose-500/20 px-1.5 py-0.5 font-mono text-[10px] text-rose-300">
                          ▲ 心率飙升 {entry.metricsSnapshot?.bpm} BPM
                        </span>
                      )}
                    </div>
                    <p>{entry.text}</p>

                    {!isDet && entry.pinnableQuote && (
                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-2">
                        <span className="text-[11px] text-amber-300/90">
                          关键供词：“{entry.pinnableQuote.excerpt}”
                        </span>
                        <button
                          type="button"
                          onClick={() => handlePinQuote(entry)}
                          disabled={alreadyPinned}
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                            alreadyPinned
                              ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                              : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                          }`}
                        >
                          <Pin className="h-3 w-3" />
                          {alreadyPinned ? '已钉入对质板' : '钉入对质板'}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            <div ref={transcriptEndRef} />
          </div>

          {/* Interrogation Action Deck */}
          <div className="flex flex-col gap-2.5 border-t border-slate-800 pt-3">
            {/* Stance selector */}
            <div className="grid grid-cols-3 gap-2">
              {STANCE_CONFIG.map((item) => {
                const Icon = item.icon;
                const active = stance === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setStance(item.id)}
                    className={`flex flex-col items-start rounded-xl border px-2.5 py-1.5 text-left transition-colors ${
                      active ? item.colorClass : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-semibold">
                      <Icon className="h-3.5 w-3.5" />
                      {item.label}
                    </div>
                    <span className="mt-0.5 text-[10px] opacity-80">{item.desc}</span>
                  </button>
                );
              })}
            </div>

            {/* Quick tactical questions */}
            <div className="flex flex-wrap gap-1.5">
              {activeSuspect.quickQuestions.map((q) => (
                <button
                  key={q.id}
                  type="button"
                  disabled={isSending || activeStatus === 'lawyered_up' || turnsLeft <= 0}
                  onClick={() => void handleSend(q.prompt, q.recommendedStance)}
                  className="rounded-lg border border-slate-700/80 bg-slate-900 px-2.5 py-1 text-xs text-slate-200 transition-colors hover:border-amber-500/60 hover:text-amber-200 disabled:opacity-40"
                >
                  ▸ {q.label}
                </button>
              ))}
            </div>

            {/* Armed confrontation chips */}
            {(armedEvidenceId || armedQuote) && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs">
                <span className="font-semibold text-amber-300">已装配质证武器：</span>
                {armedEvidenceId && (
                  <span className="inline-flex items-center gap-1 rounded bg-sky-500/20 px-2 py-0.5 text-sky-200">
                    物证 {EVIDENCE_MAP[armedEvidenceId]?.code} · {EVIDENCE_MAP[armedEvidenceId]?.title}
                    <button
                      type="button"
                      onClick={() => setArmedEvidenceId(null)}
                      className="ml-1 text-sky-300 hover:text-white"
                      aria-label="取消装配物证"
                    >
                      ×
                    </button>
                  </span>
                )}
                {armedQuote && (
                  <span className="inline-flex items-center gap-1 rounded bg-rose-500/20 px-2 py-0.5 text-rose-200">
                    {armedQuote.suspectName}供词：{armedQuote.text.slice(0, 22)}…
                    <button
                      type="button"
                      onClick={() => setArmedQuoteId(null)}
                      className="ml-1 text-rose-300 hover:text-white"
                      aria-label="取消装配供词"
                    >
                      ×
                    </button>
                  </span>
                )}
              </div>
            )}

            {/* Free-text Input */}
            <div className="flex items-end gap-2">
              <textarea
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                disabled={isSending || activeStatus === 'lawyered_up' || turnsLeft <= 0}
                placeholder={
                  activeStatus === 'lawyered_up'
                    ? `${activeSuspect.name}已呼叫律师锁死，请切换其他嫌疑人或直接结案`
                    : turnsLeft <= 0
                      ? '行动点已耗尽，请点击右上角「结案指认」提交最终推理'
                      : `向 ${activeSuspect.name} 提问（也可直接装配左侧证物或右侧供词后按回车甩出对质）`
                }
                className="interrogate-input flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none disabled:opacity-50"
              />
              <button
                type="button"
                disabled={
                  isSending ||
                  activeStatus === 'lawyered_up' ||
                  turnsLeft <= 0 ||
                  (!inputText.trim() && !armedEvidenceId && !armedQuote)
                }
                onClick={() => void handleSend()}
                className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-amber-500 px-4 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-400 disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
                {isSending ? '审讯中…' : '发问'}
              </button>
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN: Cross-Examination Quote Pinboard & Case Brief */}
        <aside className="flex flex-col gap-4 lg:col-span-3">
          {/* Pinned Quotes Board */}
          <section className="flex flex-1 flex-col rounded-2xl border border-slate-800 bg-[#101622]/90 p-3.5">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <Pin className="h-3.5 w-3.5 text-rose-400" />
                跨席供词对质板
              </h2>
              <span className="font-mono text-[11px] text-rose-300">{pinnedQuotes.length} 条</span>
            </div>

            {pinnedQuotes.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 bg-slate-950/40 p-5 text-center text-xs text-slate-500">
                <Pin className="mb-2 h-6 w-6 text-slate-600" />
                <p className="leading-relaxed">
                  在审讯记录中点击 <strong className="text-amber-300">「钉入对质板」</strong> 固定关键证言，随后切到另一名嫌疑人甩出拍脸，触发 <strong className="text-rose-300">💥 证词裂隙</strong>！
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-2 overflow-y-auto pr-1">
                {pinnedQuotes.map((q) => {
                  const isSameSuspect = q.suspectId === activeSuspectId;
                  const isArmed = armedQuoteId === q.id;
                  return (
                    <div
                      key={q.id}
                      className={`rounded-xl border p-2.5 text-xs transition-colors ${
                        isArmed
                          ? 'border-rose-400 bg-rose-500/15 ring-1 ring-rose-400/50'
                          : 'border-slate-800 bg-slate-900/80'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-amber-300">来自 {q.suspectName}</span>
                        <span className="font-mono text-slate-500">T{q.turnNumber}</span>
                      </div>
                      <p className="mt-1 leading-relaxed text-slate-200">“{q.text}”</p>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        {isSameSuspect ? (
                          <span className="text-[10px] text-slate-500">请切换其他嫌疑人使用</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setArmedQuoteId(isArmed ? null : q.id);
                              if (!isArmed) setArmedEvidenceId(null);
                            }}
                            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                              isArmed
                                ? 'bg-rose-500 text-white'
                                : 'border border-rose-500/50 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20'
                            }`}
                          >
                            <Zap className="h-3 w-3" />
                            {isArmed ? '已装配对质' : `甩给 ${activeSuspect.name} 对质`}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Compact Case Brief & Strategy Tip */}
          <section className="rounded-2xl border border-slate-800 bg-[#101622]/90 p-3.5 text-xs">
            <h2 className="mb-1.5 font-semibold uppercase tracking-wider text-amber-400">案情简报 · 破局提示</h2>
            <p className="leading-relaxed text-slate-300">{CASE_META.brief}</p>
            <div className="mt-2.5 rounded-lg border border-slate-800 bg-slate-950/80 p-2.5 text-[11px] leading-relaxed text-slate-400">
              <strong className="text-slate-200">侦探法则：</strong>
              先从心理防线最薄弱的 <strong className="text-amber-300">老周</strong> 入手套出巡楼目击 → 钉住供词甩给 <strong className="text-sky-300">陈默</strong> 触发裂隙 → 拿到新目击与物证合围 <strong className="text-rose-300">林知微</strong>！
            </div>
          </section>
        </aside>
      </main>

      {/* MODAL 1: Agent Engineering Inspector (for Best Agent Engineering Award) */}
      <ModalDialog
        open={inspectorOpen}
        onClose={() => setInspectorOpen(false)}
        title="Agent 工程观测器 · 记忆隔离与状态机审计"
        subtitle="实时验证多 Agent 上下文物理隔离边界、真相图谱挂载节点与每次状态跃迁 Delta 日志"
      >
        <div className="flex flex-col gap-5 text-xs">
          <div>
            <h2 className="mb-2 font-semibold text-sky-300">
              1. 当前席位（{activeSuspect.name}）物理记忆隔离矩阵
            </h2>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {TRUTH_GRAPH.map((node) => {
                const injected = node.knownBy.includes(activeSuspectId);
                return (
                  <div
                    key={node.id}
                    className={`rounded-lg border p-2.5 ${
                      injected
                        ? 'border-emerald-500/40 bg-emerald-500/10'
                        : 'border-slate-800 bg-slate-950/70 opacity-70'
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono text-[11px]">
                      <span className="font-bold text-slate-200">
                        {node.id} · {node.time} @ {node.location}
                      </span>
                      <span className={injected ? 'text-emerald-300' : 'text-slate-500'}>
                        {injected ? '已注入私有记忆' : '物理隔离屏蔽'}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400">
                      {injected ? '（为防剧透已脱敏：该 Agent 持有本节点私有记忆切片）' : '（该 Agent 上下文不可见此节点，防止跨角色串台幻觉）'}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <h2 className="mb-2 font-semibold text-amber-300">2. 量化状态跃迁与护栏审计日志（最近 {deltaLogs.length} 轮）</h2>
            {deltaLogs.length === 0 ? (
              <p className="rounded-lg border border-slate-800 bg-slate-950 p-4 text-slate-500">
                尚无审讯记录。发出一轮提问或证物拍脸后，这里将实时记录每一帧心理指标 Delta 与防幻觉仲裁结论。
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {deltaLogs.map((log) => (
                  <div key={log.id} className="rounded-lg border border-slate-800 bg-slate-950/90 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                      <span className="font-bold text-slate-100">
                        T{log.turn} · {log.suspectName} · {log.triggerLabel}
                      </span>
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-sky-300">{log.engineUsed}</span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-3 font-mono text-[11px] text-slate-300">
                      <span>Calm: {log.before.calm} → {log.after.calm}</span>
                      <span>Trust: {log.before.trust} → {log.after.trust}</span>
                      <span>Stress: {log.before.stress} → {log.after.stress}</span>
                      <span>BPM: {log.before.bpm} → {log.after.bpm}</span>
                    </div>
                    <p className="mt-1 text-[11px] text-emerald-300/90">{log.guardrailNote}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </ModalDialog>

      {/* MODAL 2: Live LLM Engine Configuration */}
      <ModalDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title="AI 审讯引擎配置（双引擎无缝切换）"
        subtitle="默认零 Key 状态机引擎即点即玩；配置魔搭 API-Inference / DeepSeek / OpenAI 兼容密钥即可激活实时大模型角色扮演 + 真相护栏"
      >
        <div className="flex flex-col gap-4 text-sm">
          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-700 bg-slate-900/80 p-3.5">
            <div>
              <div className="font-semibold text-slate-100">启用浏览器 BYOK 实时大模型推理</div>
              <div className="text-xs text-slate-400">密钥仅存于当前标签页 sessionStorage，绝不落盘或上传第三方</div>
            </div>
            <input
              type="checkbox"
              checked={llmConfig.enabled}
              onChange={(e) => saveLlmConfig({ ...llmConfig, enabled: e.target.checked })}
              className="h-4 w-4"
            />
          </label>

          <div className="flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-slate-300">OpenAI 兼容接口 Base URL（默认魔搭 ModelScope API-Inference）</span>
              <input
                type="url"
                value={llmConfig.baseUrl}
                onChange={(e) => saveLlmConfig({ ...llmConfig, baseUrl: e.target.value })}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-slate-300">模型 ID</span>
              <input
                type="text"
                value={llmConfig.model}
                onChange={(e) => saveLlmConfig({ ...llmConfig, model: e.target.value })}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-slate-300">API Key（留空则自动使用服务端密钥或本地高拟真状态机引擎）</span>
              <input
                type="password"
                value={llmConfig.apiKey}
                onChange={(e) => saveLlmConfig({ ...llmConfig, apiKey: e.target.value })}
                placeholder="ms-... 或 sk-..."
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
              />
            </label>
          </div>
        </div>
      </ModalDialog>

      {/* MODAL 3: Final Verdict & Forensic Poster Export */}
      <ModalDialog
        open={verdictOpen}
        onClose={() => setVerdictOpen(false)}
        title="最终结案指认 · 签发逮捕与搜查令"
        subtitle="请根据你撬出的证词裂隙与物证链条，锁定盗窃「星曜-IV」的真凶、藏匿点与灭证共犯"
      >
        {!verdictResult ? (
          <div className="flex flex-col gap-4 text-sm">
            <div>
              <div className="mb-2 text-xs font-semibold text-amber-300">1. 谁盗走了「星曜-IV」原型芯片？（主谋）</div>
              <div className="grid grid-cols-3 gap-2">
                {SUSPECTS.map((s) => (
                  <label
                    key={s.id}
                    className={`flex cursor-pointer flex-col rounded-xl border p-3 transition-colors ${
                      verdictForm.culpritId === s.id
                        ? 'border-amber-400 bg-amber-500/15'
                        : 'border-slate-700 bg-slate-900/70'
                    }`}
                  >
                    <input
                      type="radio"
                      name="culprit"
                      checked={verdictForm.culpritId === s.id}
                      onChange={() => setVerdictForm({ ...verdictForm, culpritId: s.id })}
                      className="sr-only"
                    />
                    <span className="font-bold text-slate-100">{s.name}</span>
                    <span className="text-[11px] text-slate-400">{s.role}</span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-2 text-xs font-semibold text-amber-300">2. 芯片此刻藏在何处？</div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {[
                  { id: 'thermos_liner', label: '银色保温杯底部防磁夹层' },
                  { id: 'microwave_top', label: '茶水间微波炉顶加密盒' },
                  { id: 'security_locker', label: '1F 保安室值班柜夹层' },
                ].map((opt) => (
                  <label
                    key={opt.id}
                    className={`flex cursor-pointer items-center rounded-xl border p-3 text-xs font-medium transition-colors ${
                      verdictForm.hidingSpot === opt.id
                        ? 'border-sky-400 bg-sky-500/15 text-sky-100'
                        : 'border-slate-700 bg-slate-900/70 text-slate-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name="hidingSpot"
                      checked={verdictForm.hidingSpot === opt.id}
                      onChange={() =>
                        setVerdictForm({
                          ...verdictForm,
                          hidingSpot: opt.id as VerdictSubmission['hidingSpot'],
                        })
                      }
                      className="sr-only"
                    />
                    {opt.label}
                  </label>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-2 text-xs font-semibold text-amber-300">3. 谁协助掩盖或销毁了 7 楼监控？</div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { id: 'zhou_quan', label: '老周（安保主管）' },
                  { id: 'chen_mo', label: '陈默（硬件工程师）' },
                  { id: 'lin_zhiwei', label: '林知微（独立作案）' },
                  { id: 'none', label: '无共犯/纯设备故障' },
                ].map((opt) => (
                  <label
                    key={opt.id}
                    className={`flex cursor-pointer items-center justify-center rounded-xl border p-2.5 text-xs font-medium transition-colors ${
                      verdictForm.accompliceId === opt.id
                        ? 'border-rose-400 bg-rose-500/15 text-rose-100'
                        : 'border-slate-700 bg-slate-900/70 text-slate-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name="accomplice"
                      checked={verdictForm.accompliceId === opt.id}
                      onChange={() =>
                        setVerdictForm({
                          ...verdictForm,
                          accompliceId: opt.id as VerdictSubmission['accompliceId'],
                        })
                      }
                      className="sr-only"
                    />
                    {opt.label}
                  </label>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-800 pt-4">
              <button
                type="button"
                onClick={() => setVerdictOpen(false)}
                className="rounded-xl border border-slate-700 px-4 py-2 text-xs text-slate-300 hover:bg-slate-800"
              >
                继续审讯
              </button>
              <button
                type="button"
                onClick={handleSubmitVerdict}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
              >
                <Gavel className="h-4 w-4" />
                签发结案报告
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4 text-sm">
            <div className="flex items-center justify-between rounded-2xl border border-amber-500/40 bg-slate-950 p-4">
              <div>
                <div className="font-mono text-xs text-amber-400">DETECTION REPORT // SCORE {verdictResult.score}/100</div>
                <div className="mt-1 text-lg font-bold text-slate-100">{verdictResult.headline}</div>
              </div>
              <div className="flex h-16 w-16 items-center justify-center rounded-xl border-2 border-emerald-400 font-mono text-4xl font-black text-emerald-400">
                {verdictResult.grade}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
                <div className="text-slate-400">锁定真凶</div>
                <div className={`mt-1 font-bold ${verdictResult.culpritCorrect ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {verdictResult.culpritCorrect ? '✓ 命中（林知微）' : '✗ 误判'}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
                <div className="text-slate-400">芯片藏匿点</div>
                <div className={`mt-1 font-bold ${verdictResult.hidingSpotCorrect ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {verdictResult.hidingSpotCorrect ? '✓ 命中（保温杯夹层）' : '✗ 误判'}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
                <div className="text-slate-400">灭证共犯</div>
                <div className={`mt-1 font-bold ${verdictResult.accompliceCorrect ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {verdictResult.accompliceCorrect ? '✓ 命中（老周）' : '✗ 误判'}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/90 p-3.5 text-xs leading-relaxed text-slate-300">
              <div className="mb-1 font-semibold text-amber-300">案件完整真相图谱</div>
              {verdictResult.summary}
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-800 pt-4">
              <button
                type="button"
                onClick={resetCase}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-4 py-2 text-xs text-slate-200 hover:bg-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                重新开局
              </button>
              <button
                type="button"
                onClick={() => downloadVerdictPoster(verdictResult)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
              >
                <Download className="h-3.5 w-3.5" />
                导出高清 PNG 结案战报
              </button>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
