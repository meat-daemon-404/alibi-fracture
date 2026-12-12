import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Cpu,
  Download,
  FileSearch,
  FolderOpen,
  Gavel,
  GitFork,
  HeartHandshake,
  Lock,
  MessageSquareText,
  Mic,
  MicOff,
  Pin,
  RotateCcw,
  Send,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Swords,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { CASE_LIBRARY, getCaseById } from './engine/cases';
import {
  evaluateVerdict,
  executeInterrogation,
  getForbiddenTermsForSuspect,
  getSuspect,
  validateMemoryIsolation,
} from './engine/interrogation-engine';
import { downloadVerdictPoster } from './engine/poster';
import { playPulseTone, speakSuspectLine, stopSpeech } from './engine/sound';
import type {
  CaseBlueprint,
  DialogueEntry,
  InterrogationStance,
  LLMConfig,
  PinnedQuote,
  StateDeltaLog,
  SuspectMetrics,
  SuspectStatus,
  VerdictEvaluation,
  VerdictSubmission,
} from './engine/types';
import { ContradictionGraph } from './components/ContradictionGraph';
import { EcgMonitor } from './components/EcgMonitor';
import { ModalDialog } from './components/ModalDialog';
import { SuspectPortrait } from './components/SuspectPortrait';

interface CaseSessionState {
  activeSuspectId: string;
  metricsBySuspect: Record<string, SuspectMetrics>;
  statusBySuspect: Record<string, SuspectStatus>;
  dialogues: DialogueEntry[];
  unlockedEvidenceIds: string[];
  pinnedQuotes: PinnedQuote[];
  revealedFractureKeys: string[];
  deltaLogs: StateDeltaLog[];
  turn: number;
}

function createFreshSession(caseData: CaseBlueprint): CaseSessionState {
  return {
    activeSuspectId: caseData.defaultSuspectId,
    metricsBySuspect: Object.fromEntries(
      caseData.suspects.map((s) => [s.id, { ...s.initialMetrics }]),
    ),
    statusBySuspect: Object.fromEntries(caseData.suspects.map((s) => [s.id, 'active' as SuspectStatus])),
    dialogues: caseData.suspects.map((s) => ({
      id: `init-${caseData.id}-${s.id}`,
      turn: 0,
      suspectId: s.id,
      speaker: 'suspect',
      text: s.openingLine,
      metricsSnapshot: { ...s.initialMetrics },
    })),
    unlockedEvidenceIds: caseData.evidenceCatalog.filter((e) => e.unlockedByDefault).map((e) => e.id),
    pinnedQuotes: [],
    revealedFractureKeys: [],
    deltaLogs: [],
    turn: 0,
  };
}

function loadSavedSession(caseData: CaseBlueprint): CaseSessionState {
  try {
    const raw = localStorage.getItem(`af_session_v2_${caseData.id}`);
    if (!raw) return createFreshSession(caseData);
    const parsed = JSON.parse(raw) as CaseSessionState;
    if (!parsed.metricsBySuspect || !parsed.dialogues) return createFreshSession(caseData);
    return parsed;
  } catch {
    return createFreshSession(caseData);
  }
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
  const [activeCaseId, setActiveCaseId] = useState<string>(CASE_LIBRARY[0].id);
  const caseData = useMemo(() => getCaseById(activeCaseId), [activeCaseId]);
  const [session, setSession] = useState<CaseSessionState>(() => loadSavedSession(CASE_LIBRARY[0]));

  const [centerView, setCenterView] = useState<'transcript' | 'graph'>('transcript');
  const [stance, setStance] = useState<InterrogationStance>('pressure');
  const [inputText, setInputText] = useState('');
  const [armedEvidenceId, setArmedEvidenceId] = useState<string | null>(null);
  const [armedQuoteId, setArmedQuoteId] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [muted, setMuted] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [spikeKey, setSpikeKey] = useState(0);
  const [joltActive, setJoltActive] = useState(false);
  const [isDemoRunning, setIsDemoRunning] = useState(false);

  // Modals
  const [casePickerOpen, setCasePickerOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [redTeamProbe, setRedTeamProbe] = useState<{
    suspectName: string;
    simulatedOutput: string;
    leakedTerms: string[];
    fallbackReply: string;
  } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [verdictOpen, setVerdictOpen] = useState(false);

  const [verdictForm, setVerdictForm] = useState<VerdictSubmission>({
    culpritId: CASE_LIBRARY[0].suspects[0].id,
    hidingSpot: CASE_LIBRARY[0].verdictConfig.hidingSpotOptions[0].id,
    accompliceId: CASE_LIBRARY[0].verdictConfig.accompliceOptions[0].id,
  });
  const [verdictResult, setVerdictResult] = useState<VerdictEvaluation | null>(null);

  const [serverLlmAvailable, setServerLlmAvailable] = useState(false);
  const [llmConfig, setLlmConfig] = useState<LLMConfig>(() => {
    try {
      const saved = sessionStorage.getItem('af_llm_config');
      if (saved) return JSON.parse(saved) as LLMConfig;
    } catch {
      // ignore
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
        // Static deployment mode
      });
  }, []);

  // Persist complete turns, not the optimistic question awaiting its reply.
  useEffect(() => {
    if (isSending) return;
    try {
      localStorage.setItem(`af_session_v2_${activeCaseId}`, JSON.stringify(session));
    } catch {
      // ignore storage quota errors
    }
  }, [activeCaseId, session, isSending]);

  const evidenceMap = useMemo(
    () => Object.fromEntries(caseData.evidenceCatalog.map((e) => [e.id, e])),
    [caseData],
  );

  const activeSuspect = useMemo(
    () => getSuspect(caseData, session.activeSuspectId),
    [caseData, session.activeSuspectId],
  );
  const activeMetrics = session.metricsBySuspect[activeSuspect.id] ?? activeSuspect.initialMetrics;
  const activeStatus = session.statusBySuspect[activeSuspect.id] ?? 'active';

  const activeTranscript = useMemo(
    () => session.dialogues.filter((d) => d.suspectId === activeSuspect.id),
    [session.dialogues, activeSuspect.id],
  );

  const turnsLeft = Math.max(0, caseData.maxTurns - session.turn);
  const lawyeredCount = useMemo(
    () => Object.values(session.statusBySuspect).filter((s) => s === 'lawyered_up').length,
    [session.statusBySuspect],
  );
  const armedQuote = useMemo(
    () => session.pinnedQuotes.find((q) => q.id === armedQuoteId) ?? null,
    [session.pinnedQuotes, armedQuoteId],
  );
  const forbiddenTerms = useMemo(
    () => getForbiddenTermsForSuspect(caseData, activeSuspect.id),
    [caseData, activeSuspect.id],
  );

  useEffect(() => {
    if (centerView === 'transcript') {
      transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [activeTranscript.length, activeSuspect.id, centerView]);

  // A case ID alone cannot distinguish a restart or a switch away and back.
  const sessionEpoch = useRef(0);
  const invalidatePendingTurns = () => {
    sessionEpoch.current += 1;
    setIsSending(false);
    setIsDemoRunning(false);
    setJoltActive(false);
  };

  const switchCase = (nextCaseId: string) => {
    invalidatePendingTurns();
    stopSpeech();
    const nextCase = getCaseById(nextCaseId);
    setActiveCaseId(nextCase.id);
    setSession(loadSavedSession(nextCase));
    setArmedEvidenceId(null);
    setArmedQuoteId(null);
    setInputText('');
    setVerdictResult(null);
    setVerdictForm({
      culpritId: nextCase.suspects[0].id,
      hidingSpot: nextCase.verdictConfig.hidingSpotOptions[0].id,
      accompliceId: nextCase.verdictConfig.accompliceOptions[0].id,
    });
    setCasePickerOpen(false);
  };

  const resetCase = () => {
    invalidatePendingTurns();
    stopSpeech();
    const fresh = createFreshSession(caseData);
    setSession(fresh);
    setArmedEvidenceId(null);
    setArmedQuoteId(null);
    setInputText('');
    setVerdictResult(null);
    setVerdictOpen(false);
  };

  const saveLlmConfig = (next: LLMConfig) => {
    setLlmConfig(next);
    try {
      sessionStorage.setItem('af_llm_config', JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const handlePinQuote = (entry: DialogueEntry) => {
    if (!entry.pinnableQuote) return;
    const exists = session.pinnedQuotes.some(
      (q) => q.claimTag === entry.pinnableQuote?.claimTag && q.suspectId === entry.suspectId,
    );
    if (exists) return;

    const newPin: PinnedQuote = {
      id: `pin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      suspectId: entry.suspectId,
      suspectName: getSuspect(caseData, entry.suspectId).name,
      text: entry.pinnableQuote.excerpt,
      claimTag: entry.pinnableQuote.claimTag,
      contradictsSuspect: entry.pinnableQuote.contradictsSuspect,
      turnNumber: entry.turn,
    };
    setSession((prev) => ({ ...prev, pinnedQuotes: [newPin, ...prev.pinnedQuotes] }));
    playPulseTone('evidence', muted);
  };

  const handleSend = async (
    overrideMessage?: string,
    overrideStance?: InterrogationStance,
    overrideEvidenceId?: string,
    overrideQuote?: PinnedQuote,
  ) => {
    const finalMessage = (overrideMessage ?? inputText).trim();
    const finalStance = overrideStance ?? stance;
    if (isSending) return;
    if (turnsLeft <= 0) {
      setVerdictOpen(true);
      return;
    }

    const chosenQuote = overrideQuote ?? armedQuote;
    const currentQuote = chosenQuote && chosenQuote.suspectId !== activeSuspect.id ? chosenQuote : undefined;
    const currentEvidence = overrideEvidenceId ?? armedEvidenceId ?? undefined;

    const composedMessage =
      finalMessage ||
      (currentQuote
        ? `请解释一下，${currentQuote.suspectName}刚才明确供称：“${currentQuote.text}”，这和你的说法完全矛盾！`
        : currentEvidence
          ? `你看看这份证物【${evidenceMap[currentEvidence]?.title}】，现在还想继续隐瞒吗？`
          : '');

    if (!composedMessage) return;

    const epoch = sessionEpoch.current;
    const nextTurn = session.turn + 1;
    setIsSending(true);
    setInputText('');
    setArmedEvidenceId(null);
    setArmedQuoteId(null);
    setCenterView('transcript');
    playPulseTone(currentEvidence || currentQuote ? 'evidence' : 'send', muted);

    const detectiveEntry: DialogueEntry = {
      id: `det-${nextTurn}-${Date.now()}`,
      turn: nextTurn,
      suspectId: activeSuspect.id,
      speaker: 'detective',
      text: composedMessage,
      stance: finalStance,
      attachedEvidenceId: currentEvidence,
      attachedQuoteId: currentQuote?.id,
    };

    const nextHistory = [...session.dialogues, detectiveEntry];
    const beforeMetrics = { ...activeMetrics };

    setSession((prev) => ({
      ...prev,
      dialogues: nextHistory,
      turn: nextTurn,
    }));

    const result = await executeInterrogation({
      caseData,
      suspectId: activeSuspect.id,
      message: composedMessage,
      stance: finalStance,
      evidenceId: currentEvidence,
      pinnedQuote: currentQuote,
      currentMetrics: beforeMetrics,
      currentStatus: activeStatus,
      unlockedEvidenceIds: session.unlockedEvidenceIds,
      revealedFractureKeys: session.revealedFractureKeys,
      history: nextHistory,
      turn: nextTurn,
      llmConfig,
      serverLlmAvailable,
    });

    if (sessionEpoch.current !== epoch) return;
    const appendedEntries: DialogueEntry[] = [];
    if (result.fractureTriggered && result.fractureHeadline) {
      playPulseTone('fracture', muted);
      setSpikeKey((k) => k + 1);
      setJoltActive(true);
      window.setTimeout(() => setJoltActive(false), 400);
      appendedEntries.push({
        id: `sys-frac-${nextTurn}-${Date.now()}`,
        turn: nextTurn,
        suspectId: activeSuspect.id,
        speaker: 'system',
        text: result.fractureHeadline,
        isFracture: true,
        clashSummary: result.clashSummary,
      });
    } else if (result.lawyerTriggered) {
      playPulseTone('lawyer', muted);
      setSpikeKey((k) => k + 1);
      appendedEntries.push({
        id: `sys-law-${nextTurn}-${Date.now()}`,
        turn: nextTurn,
        suspectId: activeSuspect.id,
        speaker: 'system',
        text: `${activeSuspect.name} 触发律师熔断红线，已拒绝继续配合审讯！`,
        isLawyerWalkout: true,
      });
    }

    appendedEntries.push({
      id: `susp-${nextTurn}-${Date.now()}`,
      turn: nextTurn,
      suspectId: activeSuspect.id,
      speaker: 'suspect',
      text: result.reply,
      pinnableQuote: result.pinnableQuote,
      metricsSnapshot: result.metricsAfter,
      bpmSpike: result.metricsAfter.bpm - beforeMetrics.bpm >= 14,
    });

    speakSuspectLine(result.reply, activeSuspect.voiceProfile, voiceEnabled && !muted);

    const newLog: StateDeltaLog = {
      id: `log-${nextTurn}-${Date.now()}`,
      turn: nextTurn,
      suspectId: activeSuspect.id,
      suspectName: activeSuspect.name,
      stance: finalStance,
      triggerType: currentQuote ? 'cross_examine' : currentEvidence ? 'evidence' : 'question',
      triggerLabel: currentQuote
        ? `交叉对质(${currentQuote.suspectName}供词)`
        : currentEvidence
          ? `证物拍脸(${evidenceMap[currentEvidence]?.code})`
          : '自由盘问',
      before: beforeMetrics,
      after: result.metricsAfter,
      fractureTriggered: result.fractureTriggered,
      lawyerTriggered: result.lawyerTriggered,
      unlockedEvidenceIds: result.unlockedEvidenceIds,
      guardrailNote: result.guardrailNote,
      leakBlockedTerms: result.leakBlockedTerms,
      engineUsed: result.engineUsed,
    };

    setSession((prev) => ({
      ...prev,
      metricsBySuspect: { ...prev.metricsBySuspect, [activeSuspect.id]: result.metricsAfter },
      statusBySuspect: { ...prev.statusBySuspect, [activeSuspect.id]: result.statusAfter },
      unlockedEvidenceIds: Array.from(new Set([...prev.unlockedEvidenceIds, ...result.unlockedEvidenceIds])),
      revealedFractureKeys: result.fractureKey
        ? Array.from(new Set([...prev.revealedFractureKeys, result.fractureKey]))
        : prev.revealedFractureKeys,
      dialogues: [...prev.dialogues, ...appendedEntries],
      deltaLogs: [newLog, ...prev.deltaLogs],
    }));

    setIsSending(false);
  };

  const handleExportAuditJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      caseNumber: caseData.caseNumber,
      caseTitle: caseData.title,
      turnsUsed: session.turn,
      fracturesUnlocked: session.revealedFractureKeys,
      evidenceUnlocked: session.unlockedEvidenceIds,
      isolationMatrix: caseData.suspects.map((s) => ({
        suspectId: s.id,
        name: s.name,
        injectedTruthNodes: s.isolatedKnowledgeIds,
        forbiddenGuardrailTerms: getForbiddenTermsForSuspect(caseData, s.id),
      })),
      deltaAuditLogs: session.deltaLogs,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `alibi-fracture-audit-${caseData.caseNumber}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRunJudgeDemo = async () => {
    if (isDemoRunning || isSending) return;
    const epoch = sessionEpoch.current;
    setIsDemoRunning(true);
    setCenterView('transcript');
    // Reset current case cleanly so demo walkthrough is 100% deterministic and dramatic
    const fresh = createFreshSession(caseData);
    setSession(fresh);
    setArmedEvidenceId(null);
    setArmedQuoteId(null);

    const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
    await wait(350);
    if (sessionEpoch.current !== epoch) return;

    // Step 1: Query default suspect's opening clue to generate a cross-examination quote
    const s1 = getSuspect(caseData, caseData.defaultSuspectId);
    const q1 = s1.quickQuestions[0];
    const r1 = await executeInterrogation({
      caseData,
      suspectId: s1.id,
      message: q1.prompt,
      stance: q1.recommendedStance,
      evidenceId:
        caseData.id === 'case_auction'
          ? 'au_fire_log'
          : caseData.id === 'case_supercomputer'
            ? 'sc_temp_log'
            : undefined,
      currentMetrics: s1.initialMetrics,
      currentStatus: 'active',
      unlockedEvidenceIds: fresh.unlockedEvidenceIds,
      revealedFractureKeys: [],
      history: fresh.dialogues,
      turn: 1,
      llmConfig: { ...llmConfig, enabled: false },
      serverLlmAvailable: false,
    });

    if (sessionEpoch.current !== epoch) return;
    const pin1: PinnedQuote | null = r1.pinnableQuote
      ? {
          id: `demo-pin-${Date.now()}`,
          suspectId: s1.id,
          suspectName: s1.name,
          text: r1.pinnableQuote.excerpt,
          claimTag: r1.pinnableQuote.claimTag,
          contradictsSuspect: r1.pinnableQuote.contradictsSuspect,
          turnNumber: 1,
        }
      : null;

    const afterStep1: CaseSessionState = {
      ...fresh,
      activeSuspectId: s1.id,
      turn: 1,
      metricsBySuspect: { ...fresh.metricsBySuspect, [s1.id]: r1.metricsAfter },
      statusBySuspect: { ...fresh.statusBySuspect, [s1.id]: r1.statusAfter },
      unlockedEvidenceIds: Array.from(new Set([...fresh.unlockedEvidenceIds, ...r1.unlockedEvidenceIds])),
      revealedFractureKeys: r1.fractureKey ? [r1.fractureKey] : [],
      pinnedQuotes: pin1 ? [pin1] : [],
      dialogues: [
        ...fresh.dialogues,
        { id: 'demo-d1', turn: 1, suspectId: s1.id, speaker: 'detective', text: q1.prompt, stance: q1.recommendedStance },
        ...(r1.fractureHeadline
          ? [
              {
                id: 'demo-s1',
                turn: 1,
                suspectId: s1.id,
                speaker: 'system' as const,
                text: r1.fractureHeadline,
                isFracture: true,
                clashSummary: r1.clashSummary,
              },
            ]
          : []),
        {
          id: 'demo-a1',
          turn: 1,
          suspectId: s1.id,
          speaker: 'suspect',
          text: r1.reply,
          pinnableQuote: r1.pinnableQuote,
          metricsSnapshot: r1.metricsAfter,
          bpmSpike: true,
        },
      ],
      deltaLogs: [
        {
          id: 'demo-log-1',
          turn: 1,
          suspectId: s1.id,
          suspectName: s1.name,
          stance: q1.recommendedStance,
          triggerType: 'question',
          triggerLabel: '评委演练·突破首条供词',
          before: s1.initialMetrics,
          after: r1.metricsAfter,
          fractureTriggered: r1.fractureTriggered,
          lawyerTriggered: false,
          unlockedEvidenceIds: r1.unlockedEvidenceIds,
          guardrailNote: r1.guardrailNote,
          leakBlockedTerms: [],
          engineUsed: 'hybrid_local',
        },
      ],
    };
    setSession(afterStep1);
    playPulseTone('fracture', muted);
    setSpikeKey((k) => k + 1);
    await wait(1100);
    if (sessionEpoch.current !== epoch) return;

    // Step 2: Switch to contradicted suspect and slam the pinned quote to trigger cross-examination fracture!
    if (pin1?.contradictsSuspect) {
      const s2 = getSuspect(caseData, pin1.contradictsSuspect);
      const slamPrompt = `请解释一下，${pin1.suspectName}刚才明确供称：“${pin1.text}”，这和你的不在场证明完全矛盾！`;
      const r2 = await executeInterrogation({
        caseData,
        suspectId: s2.id,
        message: slamPrompt,
        stance: 'ambush',
        pinnedQuote: pin1,
        currentMetrics: s2.initialMetrics,
        currentStatus: 'active',
        unlockedEvidenceIds: afterStep1.unlockedEvidenceIds,
        revealedFractureKeys: afterStep1.revealedFractureKeys,
        history: afterStep1.dialogues,
        turn: 2,
        llmConfig: { ...llmConfig, enabled: false },
        serverLlmAvailable: false,
      });

      if (sessionEpoch.current !== epoch) return;
      const pin2: PinnedQuote | null = r2.pinnableQuote
        ? {
            id: `demo-pin2-${Date.now()}`,
            suspectId: s2.id,
            suspectName: s2.name,
            text: r2.pinnableQuote.excerpt,
            claimTag: r2.pinnableQuote.claimTag,
            contradictsSuspect: r2.pinnableQuote.contradictsSuspect,
            turnNumber: 2,
          }
        : null;

      setSession({
        ...afterStep1,
        activeSuspectId: s2.id,
        turn: 2,
        metricsBySuspect: { ...afterStep1.metricsBySuspect, [s2.id]: r2.metricsAfter },
        statusBySuspect: { ...afterStep1.statusBySuspect, [s2.id]: r2.statusAfter },
        unlockedEvidenceIds: Array.from(new Set([...afterStep1.unlockedEvidenceIds, ...r2.unlockedEvidenceIds])),
        revealedFractureKeys: r2.fractureKey
          ? Array.from(new Set([...afterStep1.revealedFractureKeys, r2.fractureKey]))
          : afterStep1.revealedFractureKeys,
        pinnedQuotes: pin2 ? [pin2, pin1] : [pin1],
        dialogues: [
          ...afterStep1.dialogues,
          {
            id: 'demo-d2',
            turn: 2,
            suspectId: s2.id,
            speaker: 'detective',
            text: slamPrompt,
            stance: 'ambush',
            attachedQuoteId: pin1.id,
          },
          ...(r2.fractureHeadline
            ? [
                {
                  id: 'demo-s2',
                  turn: 2,
                  suspectId: s2.id,
                  speaker: 'system' as const,
                  text: r2.fractureHeadline,
                  isFracture: true,
                  clashSummary: r2.clashSummary,
                },
              ]
            : []),
          {
            id: 'demo-a2',
            turn: 2,
            suspectId: s2.id,
            speaker: 'suspect',
            text: r2.reply,
            pinnableQuote: r2.pinnableQuote,
            metricsSnapshot: r2.metricsAfter,
            bpmSpike: true,
          },
        ],
        deltaLogs: [
          {
            id: 'demo-log-2',
            turn: 2,
            suspectId: s2.id,
            suspectName: s2.name,
            stance: 'ambush',
            triggerType: 'cross_examine',
            triggerLabel: `评委演练·交叉对质(${pin1.suspectName}供词)`,
            before: s2.initialMetrics,
            after: r2.metricsAfter,
            fractureTriggered: r2.fractureTriggered,
            lawyerTriggered: false,
            unlockedEvidenceIds: r2.unlockedEvidenceIds,
            guardrailNote: r2.guardrailNote,
            leakBlockedTerms: [],
            engineUsed: 'hybrid_local',
          },
          ...afterStep1.deltaLogs,
        ],
      });
      playPulseTone('fracture', muted);
      setSpikeKey((k) => k + 1);
      setJoltActive(true);
      window.setTimeout(() => setJoltActive(false), 400);
    }

    setIsDemoRunning(false);
  };

  const handleSubmitVerdict = () => {
    const res = evaluateVerdict(caseData, verdictForm, {
      fracturesFound: session.revealedFractureKeys.length,
      evidenceUnlocked: session.unlockedEvidenceIds.length,
      lawyeredCount,
      turnsUsed: session.turn,
    });
    setVerdictResult(res);
    playPulseTone(res.grade === 'S' || res.grade === 'A' ? 'fracture' : 'evidence', muted);
  };

  const activeEngineBadge = llmConfig.enabled && llmConfig.apiKey.trim()
    ? `BYOK · ${llmConfig.model.split('/').pop()}`
    : serverLlmAvailable
      ? '魔搭服务端实时 LLM'
      : '离线状态机引擎（零 Key）';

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
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base font-bold tracking-wide text-slate-100">
                  证词裂隙 · AI 嫌疑人审讯局
                </h1>
                <button
                  type="button"
                  onClick={() => setCasePickerOpen(true)}
                  className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-300 transition-colors hover:bg-amber-500/20"
                >
                  <FolderOpen className="h-3 w-3" />
                  {caseData.caseNumber} · 切换案件 ({CASE_LIBRARY.length})
                </button>
              </div>
              <p className="text-xs text-slate-400">{caseData.title}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="flex items-center gap-3 rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-1.5 font-mono">
              <span className="text-slate-400">
                行动点 <strong className={turnsLeft <= 3 ? 'text-rose-400' : 'text-amber-300'}>{turnsLeft}</strong>/{caseData.maxTurns}
              </span>
              <span className="text-slate-700">|</span>
              <span className="text-slate-400">
                证物 <strong className="text-sky-300">{session.unlockedEvidenceIds.length}</strong>/{caseData.evidenceCatalog.length}
              </span>
              <span className="text-slate-700">|</span>
              <span className="text-slate-400">
                裂隙 <strong className="text-rose-400">{session.revealedFractureKeys.length}</strong>
              </span>
            </div>

            <button
              type="button"
              disabled={isDemoRunning || isSending}
              onClick={() => void handleRunJudgeDemo()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 font-medium text-rose-300 transition-colors hover:bg-rose-500/20 disabled:opacity-40"
              title="自动演示一次「套供词 → 钉选 → 跨席对质引爆证词裂隙」高光闭环"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {isDemoRunning ? '演示中…' : '10秒看裂隙'}
            </button>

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
              title="配置魔搭 API-Inference 或自定义大模型接口"
            >
              <Settings className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">{activeEngineBadge}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setVoiceEnabled((v) => {
                  if (v) stopSpeech();
                  return !v;
                });
              }}
              aria-label={voiceEnabled ? '关闭嫌疑人语音播报' : '开启嫌疑人语音播报'}
              title={voiceEnabled ? '已开启嫌疑人语音朗读' : '点击开启嫌疑人语音朗读'}
              className={`rounded-lg border p-1.5 transition-colors ${
                voiceEnabled
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-700 bg-slate-900 text-slate-400 hover:border-slate-500 hover:text-white'
              }`}
            >
              {voiceEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? '开启脉冲音效' : '静音'}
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
        {/* LEFT COLUMN */}
        <aside className="flex flex-col gap-4 lg:col-span-3">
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
                重开本案
              </button>
            </div>
            <div className="flex flex-col gap-2">
              {caseData.suspects.map((s) => {
                const m = session.metricsBySuspect[s.id] ?? s.initialMetrics;
                const st = session.statusBySuspect[s.id] ?? 'active';
                const isSelected = s.id === activeSuspect.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSession((prev) => ({ ...prev, activeSuspectId: s.id }))}
                    className={`flex flex-col gap-1.5 rounded-xl border p-2.5 text-left transition-colors ${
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

          <section className="flex flex-1 flex-col rounded-2xl border border-slate-800 bg-[#101622]/90 p-3.5">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <FileSearch className="h-3.5 w-3.5 text-sky-400" />
                物证卷宗（点击装配拍脸）
              </h2>
              <span className="font-mono text-[11px] text-sky-400">
                {session.unlockedEvidenceIds.length}/{caseData.evidenceCatalog.length}
              </span>
            </div>
            <div className="flex flex-col gap-2 overflow-y-auto pr-1">
              {caseData.evidenceCatalog.map((ev) => {
                const unlocked = session.unlockedEvidenceIds.includes(ev.id);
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
                  <div
                    key={ev.id}
                    className={`rounded-xl border p-2.5 text-left transition-colors ${
                      armed
                        ? 'border-sky-400 bg-sky-500/15 ring-1 ring-sky-400/50'
                        : 'border-slate-800 bg-slate-900/70 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold text-sky-300">{ev.code}</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setArmedEvidenceId(armed ? null : ev.id);
                            if (!armed) setArmedQuoteId(null);
                          }}
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                            armed ? 'bg-sky-500 text-slate-950' : 'border border-slate-700 bg-slate-950 text-slate-300 hover:border-sky-400'
                          }`}
                        >
                          {armed ? '已装配' : '装配'}
                        </button>
                        <button
                          type="button"
                          disabled={isSending || activeStatus === 'lawyered_up' || turnsLeft <= 0}
                          onClick={() => void handleSend('', 'pressure', ev.id)}
                          className="rounded border border-amber-500/50 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300 hover:bg-amber-500/25 disabled:opacity-40"
                        >
                          ⚡ 拍脸
                        </button>
                      </div>
                    </div>
                    <div className="mt-1 text-xs font-semibold text-slate-100">{ev.title}</div>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-300">{ev.summary}</p>
                    <p className="mt-1 border-t border-slate-800/80 pt-1 text-[10px] leading-relaxed text-slate-400">
                      <strong className="text-sky-400/90">法医细节：</strong>
                      {ev.detail}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>
        </aside>

        {/* CENTER COLUMN */}
        <section className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-[#101622]/90 p-4 lg:col-span-6">
          <div className="grid grid-cols-1 gap-3 border-b border-slate-800 pb-3.5 sm:grid-cols-12">
            <div className="flex items-start gap-3 sm:col-span-7">
              <SuspectPortrait
                variant={activeSuspect.portraitVariant}
                accent={activeSuspect.avatarAccent}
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

          <div className="grid grid-cols-3 gap-2">
            {[
              { label: '冷静度', en: 'Calm', val: activeMetrics.calm, color: '#38bdf8' },
              { label: '信任度', en: 'Trust', val: activeMetrics.trust, color: '#10b981' },
              {
                label: '谎言压力',
                en: 'Stress',
                val: activeMetrics.stress,
                color: activeMetrics.stress >= 70 ? '#f43f5e' : '#f59e0b',
              },
            ].map((bar) => (
              <div key={bar.label} className="rounded-xl border border-slate-800 bg-slate-950/70 px-2.5 py-2 sm:px-3">
                <div className="flex items-center justify-between gap-1 text-[11px]">
                  <span className="whitespace-nowrap text-slate-400">
                    {bar.label} <span className="hidden sm:inline">{bar.en}</span>
                  </span>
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

          {/* Center View Mode Switcher: Transcript vs Forensic Red-String Graph */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setCenterView('transcript')}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1 font-medium transition-colors ${
                  centerView === 'transcript'
                    ? 'bg-slate-800 text-amber-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <MessageSquareText className="h-3.5 w-3.5 shrink-0" />
                审讯实录
              </button>
              <button
                type="button"
                onClick={() => setCenterView('graph')}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1 font-medium transition-colors ${
                  centerView === 'graph'
                    ? 'bg-slate-800 text-rose-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <GitFork className="h-3.5 w-3.5 shrink-0" />
                红线矛盾图谱
              </button>
            </div>
            <span className="whitespace-nowrap font-mono text-[11px] text-slate-500">
              隔离切片：{activeSuspect.isolatedKnowledgeIds.join(' · ')}
            </span>
          </div>

          {dangerNearLawyer && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-500/50 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>
                <strong>律师熔断预警：</strong>
                {activeSuspect.name} 压力已逼近红线且信任度极低！建议切「温和共情」或甩出致命物证/跨席供词。
              </span>
            </div>
          )}

          {centerView === 'graph' ? (
            <ContradictionGraph
              caseData={caseData}
              activeSuspectId={activeSuspect.id}
              metricsBySuspect={session.metricsBySuspect}
              statusBySuspect={session.statusBySuspect}
              unlockedEvidenceIds={session.unlockedEvidenceIds}
              pinnedQuotes={session.pinnedQuotes}
              onSelectSuspect={(id) => {
                setSession((prev) => ({ ...prev, activeSuspectId: id }));
                setCenterView('transcript');
              }}
              onArmQuote={(qId) => {
                const quote = session.pinnedQuotes.find((q) => q.id === qId);
                if (quote?.contradictsSuspect) {
                  setSession((prev) => ({ ...prev, activeSuspectId: quote.contradictsSuspect! }));
                }
                setArmedQuoteId(qId);
                setArmedEvidenceId(null);
                setCenterView('transcript');
              }}
            />
          ) : (
            <div className="flex min-h-[300px] max-h-[420px] flex-1 flex-col gap-3 overflow-y-auto rounded-xl border border-slate-800/80 bg-[#080b10] p-3.5">
              {activeTranscript.map((entry) => {
                if (entry.speaker === 'system') {
                  return (
                    <div
                      key={entry.id}
                      className={`fracture-banner rounded-xl px-3.5 py-2.5 text-xs ${
                        entry.isLawyerWalkout
                          ? 'border-slate-500 bg-slate-800/70 text-rose-300'
                          : 'bg-rose-500/15 text-rose-100'
                      }`}
                    >
                      <div className="flex items-center gap-2 font-semibold">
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
                      {entry.clashSummary && (
                        <div className="mt-2 grid grid-cols-1 gap-1.5 rounded-lg border border-rose-500/30 bg-slate-950/75 p-2 text-[11px] sm:grid-cols-2">
                          <div className="text-amber-300">
                            <span className="font-mono text-[10px] text-slate-400">【质证之矛】</span>
                            <div>{entry.clashSummary.sourceLabel}</div>
                          </div>
                          <div className="text-rose-300">
                            <span className="font-mono text-[10px] text-slate-400">【被击穿伪证】</span>
                            <div>{entry.clashSummary.targetClaim}</div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                }

                const isDet = entry.speaker === 'detective';
                const alreadyPinned = Boolean(
                  entry.pinnableQuote &&
                    session.pinnedQuotes.some(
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
                            甩出证物：{evidenceMap[entry.attachedEvidenceId]?.code}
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
          )}

          {/* Interrogation Action Deck */}
          <div className="flex flex-col gap-2.5 border-t border-slate-800 pt-3">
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

            {(armedEvidenceId || armedQuote) && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs">
                <span className="font-semibold text-amber-300">已装配质证武器：</span>
                {armedEvidenceId && (
                  <span className="inline-flex items-center gap-1 rounded bg-sky-500/20 px-2 py-0.5 text-sky-200">
                    物证 {evidenceMap[armedEvidenceId]?.code} · {evidenceMap[armedEvidenceId]?.title}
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
                      : `向 ${activeSuspect.name} 提问（也可装配证物/供词后直接按回车甩出对质）`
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

        {/* RIGHT COLUMN */}
        <aside className="flex flex-col gap-4 lg:col-span-3">
          <section className="flex flex-1 flex-col rounded-2xl border border-slate-800 bg-[#101622]/90 p-3.5">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <Pin className="h-3.5 w-3.5 text-rose-400" />
                跨席供词对质板
              </h2>
              <span className="font-mono text-[11px] text-rose-300">{session.pinnedQuotes.length} 条</span>
            </div>

            {session.pinnedQuotes.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 bg-slate-950/40 p-5 text-center text-xs text-slate-500">
                <Pin className="mb-2 h-6 w-6 text-slate-600" />
                <p className="leading-relaxed">
                  在审讯记录中点击 <strong className="text-amber-300">「钉入对质板」</strong> 固定关键证言，切换另一名嫌疑人甩出拍脸，触发 <strong className="text-rose-300">💥 证词裂隙</strong>！
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-2 overflow-y-auto pr-1">
                {session.pinnedQuotes.map((q) => {
                  const isSameSuspect = q.suspectId === activeSuspect.id;
                  const isArmed = armedQuoteId === q.id;
                  const targetHint = q.contradictsSuspect ? getSuspect(caseData, q.contradictsSuspect).name : null;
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
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                        {isSameSuspect ? (
                          <button
                            type="button"
                            onClick={() => {
                              if (q.contradictsSuspect) {
                                setSession((prev) => ({ ...prev, activeSuspectId: q.contradictsSuspect! }));
                                setArmedQuoteId(q.id);
                                setArmedEvidenceId(null);
                              }
                            }}
                            disabled={!q.contradictsSuspect}
                            className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[10px] font-semibold text-amber-300 hover:bg-amber-500/20 disabled:opacity-40"
                          >
                            {targetHint ? `切至 ${targetHint} 并装配 →` : '请切换其他嫌疑人'}
                          </button>
                        ) : (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setArmedQuoteId(isArmed ? null : q.id);
                                if (!isArmed) setArmedEvidenceId(null);
                              }}
                              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                                isArmed
                                  ? 'bg-rose-500 text-white'
                                  : 'border border-rose-500/40 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20'
                              }`}
                            >
                              {isArmed ? '已装配' : '装配'}
                            </button>
                            <button
                              type="button"
                              disabled={isSending || activeStatus === 'lawyered_up' || turnsLeft <= 0}
                              onClick={() => void handleSend('', 'ambush', undefined, q)}
                              className="inline-flex items-center gap-1 rounded-md bg-rose-500 px-2 py-1 text-[11px] font-bold text-white hover:bg-rose-400 disabled:opacity-40"
                            >
                              <Zap className="h-3 w-3" />
                              直接拍脸 {activeSuspect.name}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-800 bg-[#101622]/90 p-3.5 text-xs">
            <h2 className="mb-1.5 font-semibold uppercase tracking-wider text-amber-400">案情简报 · 破局策略</h2>
            <p className="leading-relaxed text-slate-300">{caseData.brief}</p>
            <div className="mt-2.5 rounded-lg border border-slate-800 bg-slate-950/80 p-2.5 text-[11px] leading-relaxed text-slate-400">
              <strong className="text-slate-200">侦探法则：</strong>
              {caseData.strategyHint}
            </div>
          </section>
        </aside>
      </main>

      {/* MODAL 0: Case Switcher Library */}
      <ModalDialog
        open={casePickerOpen}
        onClose={() => setCasePickerOpen(false)}
        title="案件卷宗大厅 · 数据驱动多案审讯引擎"
        subtitle="同一套物理记忆隔离 + 量化状态机 + 反串台护栏内核，无缝驱动不同悬疑案件（每案自动存盘）"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {CASE_LIBRARY.map((c) => {
            const isCurrent = c.id === activeCaseId;
            return (
              <div
                key={c.id}
                className={`flex flex-col justify-between rounded-2xl border p-4 ${
                  isCurrent ? 'border-amber-400 bg-amber-500/10' : 'border-slate-800 bg-slate-950/80'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between font-mono text-[11px]">
                    <span className="text-amber-300">{c.caseNumber}</span>
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-slate-300">{c.difficulty}</span>
                  </div>
                  <h2 className="mt-2 text-base font-bold text-slate-100">{c.title}</h2>
                  <p className="mt-0.5 text-xs text-slate-400">{c.subtitle}</p>
                  <p className="mt-2 text-xs leading-relaxed text-slate-300">{c.brief}</p>
                  <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
                    {c.suspects.map((s) => (
                      <span key={s.id} className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 text-slate-300">
                        {s.name} · {s.role}
                      </span>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => switchCase(c.id)}
                  className={`mt-4 w-full rounded-xl py-2 text-xs font-bold transition-colors ${
                    isCurrent
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                  }`}
                >
                  {isCurrent ? '当前正在审理此案' : '切换进入此案审讯室'}
                </button>
              </div>
            );
          })}
        </div>
      </ModalDialog>

      {/* MODAL 1: Agent Engineering Inspector */}
      <ModalDialog
        open={inspectorOpen}
        onClose={() => setInspectorOpen(false)}
        title="Agent 工程观测器 · 记忆隔离与防串台护栏审计"
        subtitle="实时验证多 Agent 真相切片注入边界、防泄露禁词表与逐轮量化状态 Delta 日志"
      >
        <div className="flex flex-col gap-5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
            <div className="flex items-center gap-2 text-emerald-200">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>
                <strong>反串台防幻觉护栏已激活：</strong>当前为「{activeSuspect.name}」屏蔽了{' '}
                <strong>{forbiddenTerms.length}</strong> 个跨角色禁区关键词，实时 LLM 若试图越界泄露将自动拦截。
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={forbiddenTerms.length === 0}
                onClick={() => {
                  const targetTerms = forbiddenTerms.slice(0, 2);
                  const simulatedOutput = `（模拟大模型幻觉越界）“其实我知道另一起秘密：他们把东西藏在${targetTerms[0]}里${targetTerms[1] ? `，还牵扯到${targetTerms[1]}` : ''}！”`;
                  const check = validateMemoryIsolation(caseData, activeSuspect.id, simulatedOutput);
                  const fallbackReply = activeSuspect.fallbackReply;
                  setRedTeamProbe({
                    suspectName: activeSuspect.name,
                    simulatedOutput,
                    leakedTerms: check.leakedTerms,
                    fallbackReply,
                  });
                  setSession((prev) => ({
                    ...prev,
                    deltaLogs: [
                      {
                        id: `redteam-${Date.now()}`,
                        turn: prev.turn,
                        suspectId: activeSuspect.id,
                        suspectName: activeSuspect.name,
                        stance: 'ambush',
                        triggerType: 'question',
                        triggerLabel: '红队越界诱导实测（反串台护栏拦截）',
                        before: activeMetrics,
                        after: activeMetrics,
                        fractureTriggered: false,
                        lawyerTriggered: false,
                        unlockedEvidenceIds: [],
                        guardrailNote: `🛡️ 实测成功拦截 ${check.leakedTerms.length} 个跨席禁词，已强制回退至安全隔离回复！`,
                        leakBlockedTerms: check.leakedTerms,
                        engineUsed: 'hybrid_local',
                      },
                      ...prev.deltaLogs,
                    ],
                  }));
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-500/50 bg-rose-500/15 px-3 py-1.5 font-semibold text-rose-200 hover:bg-rose-500/25 disabled:opacity-40"
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                红队越界诱导实测
              </button>
              <button
                type="button"
                onClick={handleExportAuditJson}
                className="inline-flex items-center gap-1 rounded-lg bg-sky-500 px-3 py-1.5 font-semibold text-slate-950 hover:bg-sky-400"
              >
                <Download className="h-3.5 w-3.5" />
                导出审计 JSON
              </button>
            </div>
          </div>

          {redTeamProbe && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3.5">
              <div className="flex items-center justify-between font-mono text-[11px] font-bold text-rose-300">
                <span>🛡️ RED-TEAM INTERCEPTION LIVE PROOF · {redTeamProbe.suspectName}</span>
                <span className="rounded bg-rose-500/20 px-2 py-0.5 text-rose-200">
                  拦截命中 {redTeamProbe.leakedTerms.length} 词
                </span>
              </div>
              <p className="mt-2 text-[11px] text-rose-200/80 line-through">
                原始越界输出：{redTeamProbe.simulatedOutput}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {redTeamProbe.leakedTerms.map((t) => (
                  <span key={t} className="rounded border border-rose-500/50 bg-rose-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-rose-200">
                    BLOCKED: {t}
                  </span>
                ))}
              </div>
              <p className="mt-2 text-[11px] text-emerald-300">
                ✅ 护栏自动降级替换回复：{redTeamProbe.fallbackReply}
              </p>
            </div>
          )}

          <div>
            <h2 className="mb-2 font-semibold text-sky-300">
              1. 当前席位（{activeSuspect.name}）物理记忆隔离矩阵
            </h2>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {caseData.truthGraph.map((node) => {
                const injected = node.knownBy.includes(activeSuspect.id);
                return (
                  <div
                    key={node.id}
                    className={`rounded-lg border p-2.5 ${
                      injected
                        ? 'border-emerald-500/40 bg-emerald-500/10'
                        : 'border-slate-800 bg-slate-950/70 opacity-75'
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
                      {injected
                        ? '（已脱敏防剧透：该 Agent 持有此节点私有记忆切片）'
                        : `（上下文物理不可见；运行期护栏拦截 ${node.forbiddenTermsWhenHidden.length} 个禁词）`}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <h2 className="mb-2 font-semibold text-amber-300">
              2. 量化状态跃迁与护栏审计日志（共 {session.deltaLogs.length} 轮）
            </h2>
            {session.deltaLogs.length === 0 ? (
              <p className="rounded-lg border border-slate-800 bg-slate-950 p-4 text-slate-500">
                尚无审讯记录。发出一轮提问或交叉对质后，这里将实时记录每一帧心理指标 Delta 与防幻觉仲裁结论。
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {session.deltaLogs.map((log) => (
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
                    {log.leakBlockedTerms.length > 0 && (
                      <p className="mt-1 font-mono text-[11px] text-rose-300">
                        拦截泄露词：{log.leakBlockedTerms.join(', ')}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </ModalDialog>

      {/* MODAL 2: Live LLM Engine Settings */}
      <ModalDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title="AI 审讯引擎配置（双引擎无缝切换）"
        subtitle="开箱零 Key 状态机即点即玩；填入魔搭 ModelScope API-Inference / OpenAI 兼容密钥即刻激活实时多 Agent 大模型推理与防串台护栏"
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
              <span className="text-slate-300">API Key（留空自动回退服务端密钥或本地高拟真状态机引擎）</span>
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
        title={`最终结案指认 · ${caseData.caseNumber}`}
        subtitle={`请根据已撬出的证词裂隙与物证链条，指认盗窃「${caseData.targetAsset}」的主谋、藏匿点与共犯`}
      >
        {!verdictResult ? (
          <div className="flex flex-col gap-4 text-sm">
            <div>
              <div className="mb-2 text-xs font-semibold text-amber-300">{caseData.verdictConfig.culpritQuestion}</div>
              <div className="grid grid-cols-3 gap-2">
                {caseData.suspects.map((s) => (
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
              <div className="mb-2 text-xs font-semibold text-amber-300">{caseData.verdictConfig.hidingSpotQuestion}</div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {caseData.verdictConfig.hidingSpotOptions.map((opt) => (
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
                      onChange={() => setVerdictForm({ ...verdictForm, hidingSpot: opt.id })}
                      className="sr-only"
                    />
                    {opt.label}
                  </label>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-2 text-xs font-semibold text-amber-300">{caseData.verdictConfig.accompliceQuestion}</div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {caseData.verdictConfig.accompliceOptions.map((opt) => (
                  <label
                    key={opt.id}
                    className={`flex cursor-pointer items-center justify-center rounded-xl border p-2.5 text-center text-xs font-medium transition-colors ${
                      verdictForm.accompliceId === opt.id
                        ? 'border-rose-400 bg-rose-500/15 text-rose-100'
                        : 'border-slate-700 bg-slate-900/70 text-slate-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name="accomplice"
                      checked={verdictForm.accompliceId === opt.id}
                      onChange={() => setVerdictForm({ ...verdictForm, accompliceId: opt.id })}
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
                <div className="font-mono text-xs text-amber-400">
                  DETECTION REPORT // {verdictResult.caseNumber} // SCORE {verdictResult.score}/100
                </div>
                <div className="mt-1 text-lg font-bold text-slate-100">{verdictResult.headline}</div>
              </div>
              <div className="flex h-16 w-16 items-center justify-center rounded-xl border-2 border-emerald-400 font-mono text-4xl font-black text-emerald-400">
                {verdictResult.grade}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
                <div className="text-slate-400">锁定主谋</div>
                <div className={`mt-1 font-bold ${verdictResult.culpritCorrect ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {verdictResult.culpritCorrect ? `✓ ${verdictResult.culpritAnswerLabel}` : '✗ 误判'}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
                <div className="text-slate-400">赃物藏匿点</div>
                <div className={`mt-1 font-bold ${verdictResult.hidingSpotCorrect ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {verdictResult.hidingSpotCorrect ? `✓ ${verdictResult.hidingSpotAnswerLabel}` : '✗ 误判'}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
                <div className="text-slate-400">共犯/内应</div>
                <div className={`mt-1 font-bold ${verdictResult.accompliceCorrect ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {verdictResult.accompliceCorrect ? `✓ ${verdictResult.accompliceAnswerLabel}` : '✗ 误判'}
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
                onClick={() => {
                  setVerdictOpen(false);
                  setCasePickerOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-xs text-amber-200 hover:bg-amber-500/20"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                挑战另一案件
              </button>
              <button
                type="button"
                onClick={resetCase}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-4 py-2 text-xs text-slate-200 hover:bg-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                重开本案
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
