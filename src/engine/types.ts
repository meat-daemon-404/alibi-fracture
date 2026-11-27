export type InterrogationStance = 'empathy' | 'pressure' | 'ambush';

export type SuspectStatus = 'active' | 'fractured' | 'lawyered_up';

export type EngineMode = 'hybrid_local' | 'server_llm' | 'byok_llm';

export interface TruthNode {
  id: string;
  time: string;
  location: string;
  fact: string;
  knownBy: string[];
  hiddenFrom: string[];
  forbiddenTermsWhenHidden: string[];
  category: 'timeline' | 'physical' | 'motive' | 'coverup';
}

export interface SuspectMetrics {
  calm: number;   // 0 - 100
  trust: number;  // 0 - 100
  stress: number; // 0 - 100
  bpm: number;    // 58 - 165
}

export interface EvidenceCard {
  id: string;
  code: string;
  title: string;
  summary: string;
  detail: string;
  unlockedByDefault: boolean;
  sourceHint: string;
  tag: 'physical' | 'digital' | 'financial' | 'forensic';
}

export interface PinnedQuote {
  id: string;
  suspectId: string;
  suspectName: string;
  text: string;
  claimTag: string;
  contradictsSuspect?: string;
  turnNumber: number;
}

export interface SuspectResponseRule {
  id: string;
  priority: number;
  matchQuoteTags?: string[];
  matchEvidenceIds?: string[];
  matchKeywordPattern?: string;
  allowKeywordOnlyFracture?: boolean;
  requireNonEmpathy?: boolean;
  requireMinStress?: number;
  skipIfFractureRevealed?: string;
  delta: { calm: number; trust: number; stress: number };
  useBaseMod?: boolean;
  isFracture?: boolean;
  fractureKey?: string;
  fractureHeadline?: string;
  clashSummary?: {
    sourceLabel: string;
    targetClaim: string;
  };
  unlockEvidenceIds?: string[];
  reply: string;
  pinnableQuote?: {
    claimTag: string;
    excerpt: string;
    contradictsSuspect?: string;
  };
  guardrailNote: string;
}

export interface SuspectProfile {
  id: string;
  name: string;
  englishName: string;
  role: string;
  age: number;
  avatarAccent: string;
  portraitVariant:
    | 'engineer'
    | 'intern'
    | 'security'
    | 'appraiser'
    | 'restorer'
    | 'electrician'
    | 'cooling_tech'
    | 'ops_lead'
    | 'ai_researcher';
  voiceProfile: { pitch: number; rate: number };
  badgeCode: string;
  publicAlibi: string;
  demeanor: string;
  initialMetrics: SuspectMetrics;
  lawyerThreshold: {
    minStress: number;
    maxTrust: number;
  };
  fractureThreshold: number;
  openingLine: string;
  fallbackReply: string;
  quickQuestions: Array<{
    id: string;
    label: string;
    prompt: string;
    recommendedStance: InterrogationStance;
  }>;
  secretBriefForLLM: string;
  isolatedKnowledgeIds: string[];
  rules: SuspectResponseRule[];
}

export interface VerdictOption {
  id: string;
  label: string;
}

export interface CaseBlueprint {
  id: string;
  caseNumber: string;
  difficulty: '标准推理' | '高难进阶';
  title: string;
  subtitle: string;
  maxTurns: number;
  targetAsset: string;
  brief: string;
  strategyHint: string;
  defaultSuspectId: string;
  truthGraph: TruthNode[];
  evidenceCatalog: EvidenceCard[];
  suspects: SuspectProfile[];
  verdictConfig: {
    culpritQuestion: string;
    hidingSpotQuestion: string;
    accompliceQuestion: string;
    hidingSpotOptions: VerdictOption[];
    accompliceOptions: VerdictOption[];
    solution: {
      culpritId: string;
      hidingSpot: string;
      accompliceId: string;
    };
    truthSummary: string;
  };
}

export interface StateDeltaLog {
  id: string;
  turn: number;
  suspectId: string;
  suspectName: string;
  stance: InterrogationStance;
  triggerType: 'question' | 'evidence' | 'cross_examine';
  triggerLabel: string;
  before: SuspectMetrics;
  after: SuspectMetrics;
  fractureTriggered: boolean;
  lawyerTriggered: boolean;
  unlockedEvidenceIds: string[];
  guardrailNote: string;
  leakBlockedTerms: string[];
  engineUsed: EngineMode;
}

export interface DialogueEntry {
  id: string;
  turn: number;
  suspectId: string;
  speaker: 'detective' | 'suspect' | 'system';
  text: string;
  stance?: InterrogationStance;
  attachedEvidenceId?: string;
  attachedQuoteId?: string;
  isFracture?: boolean;
  isLawyerWalkout?: boolean;
  clashSummary?: {
    sourceLabel: string;
    targetClaim: string;
  };
  pinnableQuote?: {
    claimTag: string;
    excerpt: string;
    contradictsSuspect?: string;
  };
  metricsSnapshot?: SuspectMetrics;
  bpmSpike?: boolean;
}

export interface LLMConfig {
  enabled: boolean;
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface InterrogationRequest {
  caseData: CaseBlueprint;
  suspectId: string;
  message: string;
  stance: InterrogationStance;
  evidenceId?: string;
  pinnedQuote?: PinnedQuote;
  currentMetrics: SuspectMetrics;
  currentStatus: SuspectStatus;
  unlockedEvidenceIds: string[];
  revealedFractureKeys: string[];
  history: DialogueEntry[];
  turn: number;
  llmConfig?: LLMConfig;
  serverLlmAvailable?: boolean;
}

export interface InterrogationResponse {
  reply: string;
  metricsAfter: SuspectMetrics;
  statusAfter: SuspectStatus;
  fractureTriggered: boolean;
  fractureKey?: string;
  fractureHeadline?: string;
  clashSummary?: {
    sourceLabel: string;
    targetClaim: string;
  };
  lawyerTriggered: boolean;
  unlockedEvidenceIds: string[];
  pinnableQuote?: {
    claimTag: string;
    excerpt: string;
    contradictsSuspect?: string;
  };
  guardrailNote: string;
  leakBlockedTerms: string[];
  engineUsed: EngineMode;
}

export interface VerdictSubmission {
  culpritId: string;
  hidingSpot: string;
  accompliceId: string;
}

export interface VerdictEvaluation {
  caseTitle: string;
  caseNumber: string;
  grade: 'S' | 'A' | 'B' | 'C';
  score: number;
  headline: string;
  culpritCorrect: boolean;
  culpritAnswerLabel: string;
  hidingSpotCorrect: boolean;
  hidingSpotAnswerLabel: string;
  accompliceCorrect: boolean;
  accompliceAnswerLabel: string;
  fracturesFound: number;
  evidenceUnlocked: number;
  evidenceTotal: number;
  lawyeredCount: number;
  turnsUsed: number;
  maxTurns: number;
  summary: string;
}
