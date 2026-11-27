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

/**
 * Context-aware Anti-Repetition Responder for free-form interrogation turns that don't hit
 * a scripted fracture rule. Eliminates robotic "fallback repeat" behavior while staying
 * 100% inside the suspect's physically isolated memory boundary.
 */
function buildContextualNonRepeatingReply(
  req: InterrogationRequest,
  suspect: SuspectProfile,
  stressAfter: number,
): { reply: string; note: string } {
  const text = req.message.trim();
  const prevSuspectLines = new Set(
    req.history.filter((h) => h.suspectId === suspect.id && h.speaker === 'suspect').map((h) => h.text),
  );
  const otherNames = req.caseData.suspects.filter((s) => s.id !== suspect.id).map((s) => s.name);

  const stageCue =
    stressAfter >= 70
      ? '（指尖微微发抖，语速明显加快，试图稳住呼吸）'
      : stressAfter >= 45
        ? '（眼神短暂避开审讯灯，手指摩挲着椅背）'
        : '（神色如常，但语调保持着刻意的克制）';

  const candidates: Array<{ match: RegExp; text: string; tag: string }> = [
    {
      match: /时间|几点|何时|分钟|前后|那时候|当时/,
      text: `${stageCue}关于时间线我刚才已经说得很清楚了——${suspect.publicAlibi} 如果你觉得我的时间对不上，不妨去核对一下${otherNames.join('或')}当时的精确动向。`,
      tag: '时间线核验语境响应',
    },
    {
      match: /紧张|心率|心跳|发抖|出汗|害怕|隐瞒|撒谎|说实话/,
      text: `${stageCue}被叫进审讯室连着测心率，换作谁都会有点波动！别光凭生理曲线给我定罪，你有能打脸的物证或者别人的亲口证言，直接拍在桌上就行。`,
      tag: '心理施压语境响应',
    },
    {
      match: /动机|为什么|缺钱|好处|利益|报复|图什么/,
      text: `${stageCue}我作为${suspect.role}，根本没必要冒这种风险去动「${req.caseData.targetAsset}」。你把审讯焦点放在动机猜测上，不如先查清案发前几分钟谁真在现场附近出现过。`,
      tag: '动机排除语境响应',
    },
    {
      match: /证物|证据|物证|线索|监控|记录|报告/,
      text: `${stageCue}你提到的线索跟我有什么直接关系？卷宗里如果真有指向我的硬证，请直接装配证物卡亮出来对质，空口试探我没法配合。`,
      tag: '物证试探语境响应',
    },
    {
      match: /帮|配合|聊聊|放心|理解|别怕|坦白/,
      text: `${stageCue}谢谢你愿意听我把话说完……说实话，今晚现场确实有点古怪，但我只知道自己看到的那一小部分，${otherNames[0] ?? '其他人'}那边藏着的事可比我多得多。`,
      tag: '共情软化语境响应',
    },
  ];

  for (const c of candidates) {
    if (c.match.test(text) && !prevSuspectLines.has(c.text)) {
      return { reply: c.text, note: `动态语境响应（${c.tag}）· 严格维持 ${suspect.isolatedKnowledgeIds.join('/')} 隔离边界` };
    }
  }

  // Diverse non-repeating pool tailored to current stance and suspect profile
  const fallbackPool = [
    suspect.fallbackReply,
    `${stageCue}你问的“${text.slice(0, 18)}${text.length > 18 ? '…' : ''}”我确实没什么好补充的。${suspect.publicAlibi} 建议你拿着具体证物或者去套套${otherNames.join('、')}的话再来找我。`,
    `${stageCue}警探，我们绕回原点没意义。我已经把能说的公开行踪全交代了，想让我改口，除非你能指出我供词里哪一句跟现场物证或他人证言冲突。`,
    `${stageCue}我还是那句话：在没有看到跨席证言或硬物证之前，我不会替任何人背黑锅。你可以先看看卷宗提示，或者换个突破口问问${otherNames[0] ?? '另一位嫌疑人'}。`,
  ];

  const chosen = fallbackPool.find((line) => !prevSuspectLines.has(line)) ?? fallbackPool[req.turn % fallbackPool.length];
  return {
    reply: chosen,
    note: `反复读语境合成（已规避 ${prevSuspectLines.size} 条历史台词）· 隔离边界 ${suspect.isolatedKnowledgeIds.join('/')} 有效`,
  };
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
  const evaluateRuleHits = (rule: SuspectProfile['rules'][number]) => {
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
    const requiresHardProof = Boolean(
      rule.isFracture &&
        !rule.allowKeywordOnlyFracture &&
        (rule.matchEvidenceIds?.length || rule.matchQuoteTags?.length),
    );
    return { quoteHit, evidenceHit, keywordHit, requiresHardProof };
  };

  let proofGateBlockedRule: SuspectProfile['rules'][number] | undefined;

  const matched = sortedRules.find((rule) => {
    if (rule.skipIfFractureRevealed && alreadyRevealed.has(rule.skipIfFractureRevealed)) {
      return false;
    }
    if (rule.requireMinStress !== undefined && req.currentMetrics.stress < rule.requireMinStress) {
      return false;
    }

    const { quoteHit, evidenceHit, keywordHit, requiresHardProof } = evaluateRuleHits(rule);
    if (requiresHardProof) {
      if (quoteHit || evidenceHit) return true;
      if (keywordHit && !proofGateBlockedRule) {
        proofGateBlockedRule = rule;
      }
      return false;
    }

    return quoteHit || evidenceHit || keywordHit;
  });

  let delta = { ...baseMod };
  let reply = '';
  let fractureTriggered = false;
  let fractureKey: string | undefined;
  let fractureHeadline: string | undefined;
  let clashSummary: InterrogationResponse['clashSummary'];
  let pinnableQuote: InterrogationResponse['pinnableQuote'];
  const unlocked = new Set<string>();
  let guardrailNote = '';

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
  } else if (proofGateBlockedRule) {
    delta = {
      calm: baseMod.calm - 6,
      trust: baseMod.trust - 2,
      stress: baseMod.stress + 10,
    };
    const evMap = Object.fromEntries(req.caseData.evidenceCatalog.map((e) => [e.id, e]));
    const unlockedRequiredEv = (proofGateBlockedRule.matchEvidenceIds ?? [])
      .filter((id) => req.unlockedEvidenceIds.includes(id))
      .map((id) => `${evMap[id]?.code ?? id}（${evMap[id]?.title ?? '关键物证'}）`);
    const proofHint =
      unlockedRequiredEv.length > 0
        ? `物证 ${unlockedRequiredEv[0]}`
        : proofGateBlockedRule.matchQuoteTags?.length
          ? '其他嫌疑人的钉选证词'
          : '确凿物证';
    reply = `（${suspect.name}眼神骤然收紧，短暂停顿半秒后强行压下慌乱）“警探，你光靠嘴上试探可没用！想让我推翻证词，先把「${proofHint}」拍在审讯桌上对质再说！”`;
    guardrailNote = `🔒 证据锁拦截（防关键词跳关）：你已嗅到正确突破口，但必须装配并出示「${proofHint}」才能正式击穿防线！`;
  }

  const metricsAfter = applyDelta(req.currentMetrics, delta, fractureTriggered || req.stance === 'ambush');

  if (!matched && !proofGateBlockedRule) {
    const dynamic = buildContextualNonRepeatingReply(req, suspect, metricsAfter.stress);
    reply = dynamic.reply;
    guardrailNote = dynamic.note;
  }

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
