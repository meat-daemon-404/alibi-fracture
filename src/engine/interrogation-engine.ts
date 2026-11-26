import type {
  CaseBlueprint,
  InterrogationRequest,
  InterrogationResponse,
  InterrogationStance,
  SuspectMetrics,
  SuspectProfile,
  SuspectStatus,
  VerdictEvaluation,
  VerdictSubmission,
} from './types';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function computeBpm(metrics: Pick<SuspectMetrics, 'calm' | 'stress'>, spike = false): number {
  const base = 64 + metrics.stress * 0.68 + (100 - metrics.calm) * 0.24;
  return clamp(spike ? base + 18 : base, 60, 162);
}

function applyDelta(
  before: SuspectMetrics,
  delta: { calm: number; trust: number; stress: number },
  spike = false,
): SuspectMetrics {
  const calm = clamp(before.calm + delta.calm, 0, 100);
  const trust = clamp(before.trust + delta.trust, 0, 100);
  const stress = clamp(before.stress + delta.stress, 0, 100);
  const bpm = computeBpm({ calm, stress }, spike);
  return { calm, trust, stress, bpm };
}

function stanceModifier(stance: InterrogationStance): { calm: number; trust: number; stress: number } {
  switch (stance) {
    case 'empathy':
      return { calm: 4, trust: 9, stress: -5 };
    case 'pressure':
      return { calm: -7, trust: -5, stress: 11 };
    case 'ambush':
      return { calm: -11, trust: -11, stress: 17 };
  }
}

export function getSuspect(caseData: CaseBlueprint, suspectId: string): SuspectProfile {
  return caseData.suspects.find((s) => s.id === suspectId) ?? caseData.suspects[0];
}

export function getIsolatedTruthForSuspect(caseData: CaseBlueprint, suspectId: string): string[] {
  return caseData.truthGraph
    .filter((node) => node.knownBy.includes(suspectId))
    .map((node) => `[${node.id} ${node.time} @ ${node.location}] ${node.fact}`);
}

export function getForbiddenTermsForSuspect(caseData: CaseBlueprint, suspectId: string): string[] {
  const terms = new Set<string>();
  for (const node of caseData.truthGraph) {
    if (!node.knownBy.includes(suspectId)) {
      for (const term of node.forbiddenTermsWhenHidden) {
        if (term.trim()) terms.add(term.trim());
      }
    }
  }
  return Array.from(terms);
}

/**
 * Runtime Anti-Hallucination & Memory-Isolation Leak Guardrail.
 * Scans any live LLM reply against facts physically hidden from this suspect.
 */
export function validateMemoryIsolation(
  caseData: CaseBlueprint,
  suspectId: string,
  replyText: string,
): { passed: boolean; leakedTerms: string[] } {
  const forbidden = getForbiddenTermsForSuspect(caseData, suspectId);
  const lower = replyText.toLowerCase();
  const leakedTerms = forbidden.filter((term) => lower.includes(term.toLowerCase()));
  return { passed: leakedTerms.length === 0, leakedTerms };
}

export function buildIsolatedSystemPrompt(req: InterrogationRequest): string {
  const suspect = getSuspect(req.caseData, req.suspectId);
  const isolatedFacts = getIsolatedTruthForSuspect(req.caseData, req.suspectId);
  const forbiddenIds = req.caseData.truthGraph
    .filter((n) => !n.knownBy.includes(req.suspectId))
    .map((n) => n.id);

  return [
    `你是推理审讯游戏《证词裂隙》案件【${req.caseData.title}】中的独立嫌疑人 Agent：${suspect.name}（${suspect.role}，${suspect.age}岁）。`,
    `你的性格与伪装：${suspect.demeanor}`,
    `你的公开口供：${suspect.publicAlibi}`,
    `你的私有记忆隔离边界（你只知道以下事实，严禁编造或提及未被注入的其他角色秘密）：`,
    ...isolatedFacts.map((f) => `- ${f}`),
    `绝对隔离禁区节点（你完全不知情）：${forbiddenIds.join(', ')}`,
    `秘密策略：${suspect.secretBriefForLLM}`,
    `当前量化心理状态：calm=${req.currentMetrics.calm}, trust=${req.currentMetrics.trust}, stress=${req.currentMetrics.stress}, bpm=${req.currentMetrics.bpm}。`,
    `侦探当前审讯姿态：${req.stance}。`,
    `请严格只输出一段合法 JSON（不要 markdown 代码块），结构如下：`,
    `{"reply":"第一人称中文口供回复（65-140字，含微表情括号描写）","delta":{"calm":-8,"trust":-4,"stress":12}}`,
  ].join('\n');
}

/**
 * Data-driven Deterministic Suspect State-Machine Engine.
 * Operates identically across ANY CaseBlueprint with zero hardcoded case branches.
 */
export function runDeterministicInterrogation(req: InterrogationRequest): InterrogationResponse {
  const suspect = getSuspect(req.caseData, req.suspectId);
  const text = req.message.toLowerCase();
  const baseMod = stanceModifier(req.stance);
  const alreadyRevealed = new Set(req.revealedFractureKeys);

  if (req.currentStatus === 'lawyered_up') {
    return {
      reply: `（${suspect.name}双手抱胸闭口不言）“我律师到场前，我不会再回答任何问题。”`,
      metricsAfter: req.currentMetrics,
      statusAfter: 'lawyered_up',
      fractureTriggered: false,
      lawyerTriggered: true,
      unlockedEvidenceIds: [],
      guardrailNote: '该席位已触发律师熔断，锁定拒绝配合状态',
      leakBlockedTerms: [],
      engineUsed: 'hybrid_local',
    };
  }

  const sortedRules = [...suspect.rules].sort((a, b) => b.priority - a.priority);
  const matched = sortedRules.find((rule) => {
    if (rule.skipIfFractureRevealed && alreadyRevealed.has(rule.skipIfFractureRevealed)) {
      return false;
    }
    if (rule.requireMinStress !== undefined && req.currentMetrics.stress < rule.requireMinStress) {
      return false;
    }

    const quoteHit = Boolean(
      rule.matchQuoteTags?.length &&
        req.pinnedQuote &&
        rule.matchQuoteTags.includes(req.pinnedQuote.claimTag),
    );
    const evidenceHit = Boolean(
      rule.matchEvidenceIds?.length &&
        req.evidenceId &&
        rule.matchEvidenceIds.includes(req.evidenceId) &&
        (!rule.requireNonEmpathy || req.stance !== 'empathy'),
    );
    const keywordHit = Boolean(
      rule.matchKeywordPattern && new RegExp(rule.matchKeywordPattern, 'i').test(text),
    );

    return quoteHit || evidenceHit || keywordHit;
  });

  let delta = { ...baseMod };
  let reply = suspect.fallbackReply;
  let fractureTriggered = false;
  let fractureKey: string | undefined;
  let fractureHeadline: string | undefined;
  let clashSummary: InterrogationResponse['clashSummary'];
  let pinnableQuote: InterrogationResponse['pinnableQuote'];
  const unlocked = new Set<string>();
  let guardrailNote = `隔离边界有效：仅加载 ${suspect.isolatedKnowledgeIds.join('/')}，屏蔽其余真相节点`;

  if (matched) {
    delta = matched.useBaseMod
      ? {
          calm: baseMod.calm + matched.delta.calm,
          trust: baseMod.trust + matched.delta.trust,
          stress: baseMod.stress + matched.delta.stress,
        }
      : { ...matched.delta };
    reply = matched.reply;
    fractureTriggered = Boolean(matched.isFracture);
    fractureKey = matched.fractureKey;
    fractureHeadline = matched.fractureHeadline;
    clashSummary = matched.clashSummary;
    pinnableQuote = matched.pinnableQuote;
    guardrailNote = matched.guardrailNote;
    for (const evId of matched.unlockEvidenceIds ?? []) {
      unlocked.add(evId);
    }
  }

  const metricsAfter = applyDelta(req.currentMetrics, delta, fractureTriggered || req.stance === 'ambush');

  const lawyerTriggered =
    !fractureTriggered &&
    metricsAfter.stress >= suspect.lawyerThreshold.minStress &&
    metricsAfter.trust <= suspect.lawyerThreshold.maxTrust;

  let statusAfter: SuspectStatus = req.currentStatus;
  if (lawyerTriggered) {
    statusAfter = 'lawyered_up';
    reply = `（${suspect.name}猛地站起身拍桌，心率冲顶）“你这是毫无底线的诱供和精神施压！我要求立刻中止审讯，在我律师到场前我拒绝再说一个字！”`;
    guardrailNote = `触发律师熔断红线（stress=${metricsAfter.stress} ≥ ${suspect.lawyerThreshold.minStress} 且 trust=${metricsAfter.trust} ≤ ${suspect.lawyerThreshold.maxTrust}）`;
  } else if (fractureTriggered || metricsAfter.stress >= suspect.fractureThreshold) {
    statusAfter = 'fractured';
  }

  return {
    reply,
    metricsAfter,
    statusAfter,
    fractureTriggered,
    fractureKey,
    fractureHeadline,
    clashSummary,
    lawyerTriggered,
    unlockedEvidenceIds: Array.from(unlocked),
    pinnableQuote,
    guardrailNote,
    leakBlockedTerms: [],
    engineUsed: 'hybrid_local',
  };
}

export async function executeInterrogation(req: InterrogationRequest): Promise<InterrogationResponse> {
  const authoritative = runDeterministicInterrogation(req);
  if (authoritative.lawyerTriggered || req.currentStatus === 'lawyered_up') {
    return authoritative;
  }

  const useByok = Boolean(req.llmConfig?.enabled && req.llmConfig.apiKey.trim());
  const useServer = !useByok && Boolean(req.serverLlmAvailable);
  if (!useByok && !useServer) {
    return authoritative;
  }

  const suspect = getSuspect(req.caseData, req.suspectId);
  const evidenceMap = Object.fromEntries(req.caseData.evidenceCatalog.map((e) => [e.id, e]));
  const systemPrompt = buildIsolatedSystemPrompt(req);
  const evidenceContext = req.evidenceId
    ? `【侦探甩出证物】${evidenceMap[req.evidenceId]?.title}：${evidenceMap[req.evidenceId]?.summary}`
    : '';
  const quoteContext = req.pinnedQuote
    ? `【侦探甩出跨席对质供词（来自${req.pinnedQuote.suspectName}）】"${req.pinnedQuote.text}"`
    : '';
  const fractureDirective = authoritative.fractureTriggered
    ? `\n【引擎仲裁指令】本轮侦探已用铁证/矛盾击穿你的防线（${authoritative.fractureHeadline}），你的回复必须顺着真相事实松口，核心事实需与以下要点一致：${authoritative.reply}`
    : '';

  const userPrompt = [evidenceContext, quoteContext, `【侦探盘问（姿态：${req.stance}）】${req.message}`, fractureDirective]
    .filter(Boolean)
    .join('\n');

  try {
    let rawContent = '';
    if (useServer) {
      const resp = await fetch('/api/interrogate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemPrompt,
          userPrompt,
          history: req.history
            .filter((h) => h.suspectId === req.suspectId && h.speaker !== 'system')
            .slice(-6)
            .map((h) => ({
              role: h.speaker === 'detective' ? 'user' : 'assistant',
              content: h.text,
            })),
        }),
      });
      if (!resp.ok) throw new Error(`Server LLM HTTP ${resp.status}`);
      const data = (await resp.json()) as { content?: string };
      rawContent = data.content ?? '';
    } else if (useByok && req.llmConfig) {
      const endpoint = `${req.llmConfig.baseUrl.replace(/\/$/, '')}/chat/completions`;
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${req.llmConfig.apiKey.trim()}`,
        },
        body: JSON.stringify({
          model: req.llmConfig.model || 'Qwen/Qwen2.5-72B-Instruct',
          temperature: 0.65,
          max_tokens: 320,
          messages: [
            { role: 'system', content: systemPrompt },
            ...req.history
              .filter((h) => h.suspectId === req.suspectId && h.speaker !== 'system')
              .slice(-6)
              .map((h) => ({
                role: h.speaker === 'detective' ? 'user' : 'assistant',
                content: h.text,
              })),
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      if (!resp.ok) throw new Error(`BYOK LLM HTTP ${resp.status}`);
      const data = (await resp.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      rawContent = data.choices?.[0]?.message?.content ?? '';
    }

    const cleaned = rawContent.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const parsed = JSON.parse(cleaned) as {
      reply?: string;
      delta?: { calm?: number; trust?: number; stress?: number };
    };

    if (!parsed.reply || parsed.reply.trim().length < 8) {
      throw new Error('Empty LLM reply');
    }

    // Anti-hallucination memory isolation guardrail check
    const leakCheck = validateMemoryIsolation(req.caseData, req.suspectId, parsed.reply);
    if (!leakCheck.passed) {
      return {
        ...authoritative,
        leakBlockedTerms: leakCheck.leakedTerms,
        guardrailNote: `🛡️ 防串台护栏拦截！实时 LLM 试图泄露隔离词 [${leakCheck.leakedTerms.join(', ')}]，已自动熔断并回退安全口供`,
        engineUsed: 'hybrid_local',
      };
    }

    const llmDelta = parsed.delta ?? {};
    const blendedMetrics = authoritative.fractureTriggered
      ? authoritative.metricsAfter
      : applyDelta(
          req.currentMetrics,
          {
            calm: clamp(Number(llmDelta.calm ?? 0), -18, 12),
            trust: clamp(Number(llmDelta.trust ?? 0), -18, 14),
            stress: clamp(Number(llmDelta.stress ?? 0), -12, 22),
          },
          req.stance === 'ambush',
        );

    return {
      ...authoritative,
      reply: parsed.reply.trim(),
      metricsAfter: blendedMetrics,
      guardrailNote: `${useServer ? '服务端' : 'BYOK'}实时 LLM 推理 + 物理隔离防漏校验通过（${suspect.isolatedKnowledgeIds.join('/')}）`,
      leakBlockedTerms: [],
      engineUsed: useServer ? 'server_llm' : 'byok_llm',
    };
  } catch {
    return {
      ...authoritative,
      guardrailNote: `${authoritative.guardrailNote}（实时 LLM 不可达，已自动无感回退至本地状态机引擎）`,
    };
  }
}

export function evaluateVerdict(
  caseData: CaseBlueprint,
  submission: VerdictSubmission,
  context: {
    fracturesFound: number;
    evidenceUnlocked: number;
    lawyeredCount: number;
    turnsUsed: number;
  },
): VerdictEvaluation {
  const { solution, hidingSpotOptions, accompliceOptions, truthSummary } = caseData.verdictConfig;
  const culpritCorrect = submission.culpritId === solution.culpritId;
  const hidingSpotCorrect = submission.hidingSpot === solution.hidingSpot;
  const accompliceCorrect = submission.accompliceId === solution.accompliceId;

  let score = 0;
  if (culpritCorrect) score += 45;
  if (hidingSpotCorrect) score += 25;
  if (accompliceCorrect) score += 15;
  score += Math.min(10, context.fracturesFound * 3);
  score += Math.min(5, Math.max(0, context.evidenceUnlocked - 3) * 2);
  score -= context.lawyeredCount * 8;
  score = clamp(score, 0, 100);

  let grade: VerdictEvaluation['grade'] = 'C';
  let headline = '证据链残缺，真凶脱逃';
  if (score >= 90 && culpritCorrect && hidingSpotCorrect && accompliceCorrect) {
    grade = 'S';
    headline = '完美破案 · 铁证闭环击穿全员伪装';
  } else if (score >= 75 && culpritCorrect) {
    grade = 'A';
    headline = '精准锁定真凶 · 关键裂隙已贯通';
  } else if (score >= 55) {
    grade = 'B';
    headline = '逼近真相 · 尚有共犯或藏匿链条遗漏';
  }

  const culpritAnswerLabel = getSuspect(caseData, solution.culpritId).name;
  const hidingSpotAnswerLabel =
    hidingSpotOptions.find((o) => o.id === solution.hidingSpot)?.label ?? solution.hidingSpot;
  const accompliceAnswerLabel =
    accompliceOptions.find((o) => o.id === solution.accompliceId)?.label ?? solution.accompliceId;

  return {
    caseTitle: caseData.title,
    caseNumber: caseData.caseNumber,
    grade,
    score,
    headline,
    culpritCorrect,
    culpritAnswerLabel,
    hidingSpotCorrect,
    hidingSpotAnswerLabel,
    accompliceCorrect,
    accompliceAnswerLabel,
    fracturesFound: context.fracturesFound,
    evidenceUnlocked: context.evidenceUnlocked,
    evidenceTotal: caseData.evidenceCatalog.length,
    lawyeredCount: context.lawyeredCount,
    turnsUsed: context.turnsUsed,
    maxTurns: caseData.maxTurns,
    summary: truthSummary,
  };
}
