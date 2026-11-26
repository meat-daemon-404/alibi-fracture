export type SuspectId = 'chen_mo' | 'lin_zhiwei' | 'zhou_quan';

export type InterrogationStance = 'empathy' | 'pressure' | 'ambush';

export type SuspectStatus = 'active' | 'fractured' | 'lawyered_up';

export type EngineMode = 'hybrid_local' | 'server_llm' | 'byok_llm';

export interface TruthNode {
  id: string;
  time: string;
  location: string;
  fact: string;
  knownBy: SuspectId[];
  hiddenFrom: SuspectId[];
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
  suspectId: SuspectId;
  suspectName: string;
  text: string;
  claimTag: string;
  contradictsSuspect?: SuspectId;
  turnNumber: number;
}

export interface SuspectProfile {
  id: SuspectId;
  name: string;
  englishName: string;
  role: string;
  age: number;
  avatarAccent: string;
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
  quickQuestions: Array<{
    id: string;
    label: string;
    prompt: string;
    recommendedStance: InterrogationStance;
  }>;
  secretBriefForLLM: string;
  isolatedKnowledgeIds: string[];
}

export interface StateDeltaLog {
  id: string;
  turn: number;
  suspectId: SuspectId;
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
  engineUsed: EngineMode;
}

export interface DialogueEntry {
  id: string;
  turn: number;
  suspectId: SuspectId;
  speaker: 'detective' | 'suspect' | 'system';
  text: string;
  stance?: InterrogationStance;
  attachedEvidenceId?: string;
  attachedQuoteId?: string;
  isFracture?: boolean;
  isLawyerWalkout?: boolean;
  pinnableQuote?: {
    claimTag: string;
    excerpt: string;
    contradictsSuspect?: SuspectId;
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
  suspectId: SuspectId;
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
  lawyerTriggered: boolean;
  unlockedEvidenceIds: string[];
  pinnableQuote?: {
    claimTag: string;
    excerpt: string;
    contradictsSuspect?: SuspectId;
  };
  guardrailNote: string;
  engineUsed: EngineMode;
}

export interface VerdictSubmission {
  culpritId: SuspectId;
  hidingSpot: 'thermos_liner' | 'microwave_top' | 'security_locker';
  accompliceId: SuspectId | 'none';
}

export interface VerdictEvaluation {
  grade: 'S' | 'A' | 'B' | 'C';
  score: number;
  headline: string;
  culpritCorrect: boolean;
  hidingSpotCorrect: boolean;
  accompliceCorrect: boolean;
  fracturesFound: number;
  evidenceUnlocked: number;
  lawyeredCount: number;
  turnsUsed: number;
  summary: string;
}
