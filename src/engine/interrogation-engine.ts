import { EVIDENCE_MAP, SUSPECT_MAP, TRUTH_GRAPH } from './case-data';
import type {
  InterrogationRequest,
  InterrogationResponse,
  InterrogationStance,
  SuspectId,
  SuspectMetrics,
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

export function getIsolatedTruthForSuspect(suspectId: SuspectId): string[] {
  return TRUTH_GRAPH.filter((node) => node.knownBy.includes(suspectId)).map(
    (node) => `[${node.id} ${node.time} @ ${node.location}] ${node.fact}`,
  );
}

export function buildIsolatedSystemPrompt(req: InterrogationRequest): string {
  const suspect = SUSPECT_MAP[req.suspectId];
  const isolatedFacts = getIsolatedTruthForSuspect(req.suspectId);
  const forbiddenIds = TRUTH_GRAPH.filter((n) => !n.knownBy.includes(req.suspectId)).map((n) => n.id);

  return [
    `你是推理审讯游戏《证词裂隙》中的独立嫌疑人 Agent：${suspect.name}（${suspect.role}，${suspect.age}岁）。`,
    `你的性格与伪装：${suspect.demeanor}`,
    `你的公开口供：${suspect.publicAlibi}`,
    `你的私有记忆隔离边界（你只知道以下事实，严禁编造或提及未被注入的其他角色秘密）：`,
    ...isolatedFacts.map((f) => `- ${f}`),
    `绝对隔离禁区节点（你完全不知情）：${forbiddenIds.join(', ')}`,
    `秘密策略：${suspect.secretBriefForLLM}`,
    `当前量化心理状态：calm=${req.currentMetrics.calm}, trust=${req.currentMetrics.trust}, stress=${req.currentMetrics.stress}, bpm=${req.currentMetrics.bpm}。`,
    `侦探当前审讯姿态：${req.stance}。`,
    `请严格只输出一段合法 JSON（不要 markdown 代码块），结构如下：`,
    `{"reply":"第一人称中文口供回复（65-140字，含微表情括号描写）","delta":{"calm":-8,"trust":-4,"stress":12},"claimExcerpt":"可选：本轮最关键的一句可钉选供词（20-45字）"}`,
  ].join('\n');
}

/**
 * Deterministic Suspect State-Machine Engine.
 * Guarantees 100% playable, logically rigorous, zero-hallucination interrogation even offline / without API keys,
 * AND serves as the authoritative guardrail & unlock arbiter when Live LLM Mode is active.
 */
export function runDeterministicInterrogation(req: InterrogationRequest): InterrogationResponse {
  const suspect = SUSPECT_MAP[req.suspectId];
  const text = req.message.toLowerCase();
  const baseMod = stanceModifier(req.stance);
  const unlocked = new Set<string>();
  const alreadyRevealed = new Set(req.revealedFractureKeys);

  let delta = { ...baseMod };
  let reply = '';
  let fractureTriggered = false;
  let fractureKey: string | undefined;
  let fractureHeadline: string | undefined;
  let pinnableQuote: InterrogationResponse['pinnableQuote'];
  let guardrailNote = `隔离边界有效：仅加载 ${suspect.isolatedKnowledgeIds.join('/')}，屏蔽其余真相节点`;

  // Check if suspect already lawyered up
  if (req.currentStatus === 'lawyered_up') {
    return {
      reply: `（${suspect.name}双手抱胸闭口不言）“我律师到场前，我不会再回答任何问题。”`,
      metricsAfter: req.currentMetrics,
      statusAfter: 'lawyered_up',
      fractureTriggered: false,
      lawyerTriggered: true,
      unlockedEvidenceIds: [],
      guardrailNote: '该席位已触发律师熔断，锁定拒绝配合状态',
      engineUsed: 'hybrid_local',
    };
  }

  // ==================== SUSPECT 1: CHEN MO ====================
  if (req.suspectId === 'chen_mo') {
    const hasZhouSightingQuote = req.pinnedQuote?.claimTag === 'zhou_saw_chen_power_room';
    const hitsPowerEvidence = req.evidenceId === 'ev_power_log';
    const asksPowerRoom = /配电|ups|扳手|停电|闸|挖矿|算力|gpu|茶水间|微波炉|u盘/.test(text);
    const asksWitnessOrCode = /0419|白板|密码|谁经过|看见|林知微|保温杯|走廊/.test(text);

    if (hasZhouSightingQuote || (hitsPowerEvidence && req.stance !== 'empathy')) {
      delta = { calm: -26, trust: -4, stress: 32 };
      fractureTriggered = true;
      fractureKey = 'cm_power_fracture';
      fractureHeadline = '陈默防线击穿：坦白私租算力断电，供出关键目击证词！';
      unlocked.add('ev_usb_mining');
      reply =
        '（指节猛地发白，呼吸骤促）……好吧！23:32 是我拧松的 UPS 阀！我私下把空闲 GPU 借出去跑了两个月算力，怕审计查出来才停电清日志，U 盘就塞在茶水间微波炉顶上——但我发誓我没碰星曜-IV！23:39 我走出茶水间时，亲眼看见林知微抱着个银色宽口保温杯，急匆匆往 702 气密室去了！';
      pinnableQuote = {
        claimTag: 'chen_saw_lin_thermos',
        excerpt: '23:39 我亲眼看见林知微抱着银色宽口保温杯，快步朝 702 气密室走去。',
        contradictsSuspect: 'lin_zhiwei',
      };
      guardrailNote = '跨席证词/配电物证命中 T1+T2+T3，解锁 EV-04 并释放针对林知微的交叉供词';
    } else if (asksPowerRoom) {
      delta = { calm: baseMod.calm - 8, trust: baseMod.trust - 2, stress: baseMod.stress + 12 };
      reply =
        '（推了推眼镜，喉结滚动了一下）配电间？我只是硬件研发，不负责物业供电。你没证据证明我去过配电间，单凭一句猜测就想扣我帽子，未免太草率了。';
      pinnableQuote = {
        claimTag: 'chen_denies_power_room',
        excerpt: '我整晚都在 705 工位调驱动，23:30 以后根本没靠近过 7 楼配电间。',
        contradictsSuspect: 'zhou_quan',
      };
      guardrailNote = 'T1 仍处隐匿态：缺少来自老周的 T2 目击证词或 EV-01 强对质';
    } else if (asksWitnessOrCode || req.evidenceId === 'ev_code_0419') {
      delta = { calm: baseMod.calm - 4, trust: baseMod.trust + 4, stress: baseMod.stress + 6 };
      reply =
        '（皱眉冷哼）0419 确实是我上周写在大白板右下角的临时维护码，整个 7 楼的实习生和工程师路过都能看见。至于停电前谁在走廊……就算我真去倒过杯水，你先把老周那边问清楚再说吧。';
      pinnableQuote = {
        claimTag: 'chen_whiteboard_code',
        excerpt: '维护码 0419 上周一直留在公共白板右下角，7 楼的实习生都能看见。',
        contradictsSuspect: 'lin_zhiwei',
      };
    } else {
      reply =
        '（双臂交叠靠在椅背上）我重申一遍，23:20 之后我在 705 写底层驱动。如果你没有关于我离开工位的目击证言或物证，我们只是在浪费这宝贵的审讯时间。';
    }
  }

  // ==================== SUSPECT 3: ZHOU QUAN ====================
  if (req.suspectId === 'zhou_quan') {
    const hasChenDenyQuote = req.pinnedQuote?.claimTag === 'chen_denies_power_room';
    const asksPatrolOrChen = /陈默|配电|23:35|巡楼|扳手|看见谁/.test(text);
    const asksCameraOrBribe = /监控|录像|5分钟|五分钟|覆盖|删|转账|钱|收买|芯片|上千万|坐牢|702|挂绳/.test(text);
    const usesBrokenMug = req.evidenceId === 'ev_broken_mug';

    if (hasChenDenyQuote || (asksPatrolOrChen && !alreadyRevealed.has('zq_saw_chen'))) {
      delta = { calm: -12, trust: 8, stress: 16 };
      fractureTriggered = true;
      fractureKey = 'zq_saw_chen';
      fractureHeadline = '老周松口：点破陈默 23:35 现身配电间！';
      reply =
        '（老周猛一拍大腿，脸色涨红）他说他没出过 705？胡扯！23:35 我巡到东侧走廊时，清清楚楚看见陈默满手灰从配电间钻出来，手里还攥着把内六角扳手！我以为工程师修电路就没多问！';
      pinnableQuote = {
        claimTag: 'zhou_saw_chen_power_room',
        excerpt: '23:35 我巡楼亲眼看见陈默满手灰、攥着内六角扳手从 7F 配电间走出来。',
        contradictsSuspect: 'chen_mo',
      };
      guardrailNote = '命中 T2 目击节点：释放针对陈默的交叉对质供词';
    } else if (
      asksCameraOrBribe ||
      usesBrokenMug ||
      req.evidenceId === 'ev_code_0419' ||
      req.currentMetrics.stress >= 52
    ) {
      if (req.stance === 'empathy' || req.currentMetrics.stress >= 42 || usesBrokenMug || /芯片|坐牢|转账|五分钟|5分钟|覆盖|挂绳/.test(text)) {
        delta = { calm: -28, trust: 6, stress: 30 };
        fractureTriggered = true;
        fractureKey = 'zq_coverup_fracture';
        fractureHeadline = '老周心理崩盘：交出蓝色工牌挂绳并坦白 3 万元删监控！';
        unlocked.add('ev_blue_lanyard');
        unlocked.add('ev_transfer_30k');
        reply =
          '（老周猛地捂住脸，声音发颤）哎哟我的妈呀，居然是上千万的核心芯片？！林知微那小姑娘骗我说只是违规带了块测试板怕被开除！23:46 我听见 702 门口碎杯子声跑过去，撞见她捂着流血的右手，地上掉着她半截蓝色实习生挂绳……23:49 她给我转了 3 万块求我把 23:40–23:45 的走廊监控覆盖掉！挂绳和转账记录我都交出来，我真不是主谋啊！';
        pinnableQuote = {
          claimTag: 'zhou_confesses_lin_bribe',
          excerpt: '23:46 我在 702 门口撞见手流血的林知微，23:49 她转我 3 万块让我删 5 分钟监控！',
          contradictsSuspect: 'lin_zhiwei',
        };
        guardrailNote = '命中 T6+T7 灭证节点，解锁 EV-05（蓝色挂绳）与 EV-06（3万转账）';
      } else {
        delta = { calm: baseMod.calm - 6, trust: baseMod.trust - 3, stress: baseMod.stress + 10 };
        reply =
          '（手指不停搓着裤缝，眼神躲闪）那台老录像机一断电就容易掉帧……警官你可别吓唬老实人，我真没多看什么。';
        pinnableQuote = {
          claimTag: 'zhou_excuse_camera',
          excerpt: '23:40–23:45 监控缺失纯粹是断电重启故障，我在 702 门口没撞见任何人。',
        };
      }
    } else {
      reply =
        '（攥紧保温杯小声嘀咕）昨晚值班挺冷清的，23:35 我上 7 楼走了一圈就回值班室了。你要真想知道 7 楼停电前谁在晃悠，多问问那些搞硬件的吧。';
    }
  }

  // ==================== SUSPECT 2: LIN ZHIWEI (CULPRIT) ====================
  if (req.suspectId === 'lin_zhiwei') {
    const hasChenThermosQuote = req.pinnedQuote?.claimTag === 'chen_saw_lin_thermos';
    const hasZhouBribeQuote = req.pinnedQuote?.claimTag === 'zhou_confesses_lin_bribe';
    const hitsLanyardOrTransfer = req.evidenceId === 'ev_blue_lanyard' || req.evidenceId === 'ev_transfer_30k';
    const hitsXray = req.evidenceId === 'ev_thermos_xray';
    const hitsBrokenMug = req.evidenceId === 'ev_broken_mug';
    const asksHandOrCup = /右手|袖|血|创可贴|伤|马克杯|瓷|保温杯|夹层|咖啡/.test(text);
    const asksAlibiOrZhou = /5楼|五楼|老周|监控|转账|3万|挂绳|0419|702/.test(text);

    if (hitsXray) {
      delta = { calm: -36, trust: -10, stress: 36 };
      fractureTriggered = true;
      fractureKey = 'lz_final_confession';
      fractureHeadline = '铁证闭环！林知微彻底崩溃认罪，确认芯片藏于保温杯夹层！';
      reply =
        '（脸色瞬间煞白，死死盯着桌上的 X 光扫查单，肩膀剧烈颤抖）……别扫了，我认。是我趁 23:40 停电用白板上的 0419 进了 702，把星曜-IV 旋进银色保温杯的防磁夹层里。出门太黑撞碎了马克杯划伤虎口，又正好撞上老周……我只能转他 3 万块删监控，以为天衣无缝……';
      guardrailNote = '终极物证 EV-07 命中 T4+T5+T8，真凶防线彻底瓦解';
    } else if (hasChenThermosQuote) {
      delta = { calm: -26, trust: -6, stress: 32 };
      fractureTriggered = true;
      fractureKey = 'lz_thermos_fracture';
      fractureHeadline = '证词裂隙！陈默目击供词击穿 5 楼不在场伪证，申请保温杯 X 光扫查！';
      unlocked.add('ev_thermos_xray');
      reply =
        '（心率警报骤响，她下意识把桌面那只银色保温杯往怀里一护，语调骤然拔高）陈默撒谎！他自己躲在配电间鬼鬼祟祟的，怎么可能 23:39 看见我——我、我只是上去拿忘在茶水间的杯子，根本没进 702！你们凭什么扣查我的保温杯！';
      pinnableQuote = {
        claimTag: 'lin_admits_on_7f',
        excerpt: '我只是 23:39 上 7 楼拿保温杯，但绝对没碰过 702 气密门！',
      };
      guardrailNote = '陈默跨席供词 T3 击中伪证矛盾，触发保护性肢体破绽，解锁终极证物 EV-07（保温杯 X 光扫查令）';
    } else if (hasZhouBribeQuote || hitsLanyardOrTransfer) {
      delta = { calm: -24, trust: -8, stress: 28 };
      fractureTriggered = true;
      fractureKey = 'lz_bribe_fracture';
      fractureHeadline = '证词裂隙！挂绳与 3 万转账击穿不在场证明，逼近芯片去向！';
      reply =
        '（嘴唇发白，指尖死死抠住袖口创可贴）……老周全说了？那 3 万块只是我撞坏了 702 门外公物怕导师扣我转正名额才给他的封口费！我确实上过 7 楼，但芯片根本不在我身上——你搜我背包也搜不出来！';
      pinnableQuote = {
        claimTag: 'lin_denies_holding_chip',
        excerpt: '我承认 23:46 在 702 门口给了老周 3 万删监控，但芯片根本不在我背包里！',
      };
      guardrailNote = '命中 T6+T7：林知微被迫承认到场与灭证，但仍死守 T5/T8（保温杯夹层）——需用陈默目击供词彻底钉死';
    } else if (hitsBrokenMug || asksHandOrCup) {
      delta = { calm: baseMod.calm - 9, trust: baseMod.trust - 4, stress: baseMod.stress + 14 };
      reply =
        '（右手迅速往身后藏了半寸，强装镇定微笑）手上的创可贴是下午裁实验打印纸划的呀。至于 702 门口碎了杯子，我 23:15 就回 5 楼休息间了，怎么可能知道走廊发生了什么？';
      pinnableQuote = {
        claimTag: 'lin_alibi_5f',
        excerpt: '我 23:15 后一直在 5 楼休息间改论文，整晚再也没上过 7 楼，手伤是裁纸划的。',
        contradictsSuspect: 'chen_mo',
      };
      guardrailNote = '触发微表情波动：尚未拿出跨席目击或挂绳/转账硬证，林知微维持 5 楼不在场伪装';
    } else if (asksAlibiOrZhou) {
      delta = { calm: baseMod.calm - 7, trust: baseMod.trust - 5, stress: baseMod.stress + 12 };
      reply =
        '（眨了眨眼，语速刻意放慢）5 楼休息间走廊没有打卡机，我一个人改完论文就睡了。老周我平时也就是进出大厅打个招呼，您不会怀疑一个实习生能搞定 7 楼停电和生物锁吧？';
      pinnableQuote = {
        claimTag: 'lin_alibi_5f',
        excerpt: '我 23:15 后一直在 5 楼休息间，停电前后根本没上过 7 楼。',
        contradictsSuspect: 'zhou_quan',
      };
    } else {
      reply =
        '（礼貌点头，视线始终避开审讯桌上的证物袋）我只是来实习半年的学生，昨晚 23:15 回 5 楼后就没再上过 7 楼。警探还有别的问题吗？';
    }
  }

  const metricsAfter = applyDelta(req.currentMetrics, delta, fractureTriggered || req.stance === 'ambush');

  // Check Lawyer Meltdown condition (only if not a decisive fracture!)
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
    lawyerTriggered,
    unlockedEvidenceIds: Array.from(unlocked),
    pinnableQuote,
    guardrailNote,
    engineUsed: 'hybrid_local',
  };
}

/**
 * Executes interrogation via Live LLM (Server proxy or Browser BYOK) when configured,
 * while strictly anchoring state transitions, evidence unlocks, and anti-hallucination guardrails
 * through the deterministic ground-truth arbiter.
 */
export async function executeInterrogation(req: InterrogationRequest): Promise<InterrogationResponse> {
  // Always compute the authoritative state/unlock arbitration first
  const authoritative = runDeterministicInterrogation(req);
  if (authoritative.lawyerTriggered || req.currentStatus === 'lawyered_up') {
    return authoritative;
  }

  const useByok = Boolean(req.llmConfig?.enabled && req.llmConfig.apiKey.trim());
  const useServer = !useByok && Boolean(req.serverLlmAvailable);

  if (!useByok && !useServer) {
    return authoritative;
  }

  const suspect = SUSPECT_MAP[req.suspectId];
  const systemPrompt = buildIsolatedSystemPrompt(req);
  const evidenceContext = req.evidenceId
    ? `【侦探甩出证物】${EVIDENCE_MAP[req.evidenceId]?.title}：${EVIDENCE_MAP[req.evidenceId]?.summary}`
    : '';
  const quoteContext = req.pinnedQuote
    ? `【侦探甩出跨席对质供词（来自${req.pinnedQuote.suspectName}）】"${req.pinnedQuote.text}"`
    : '';
  const fractureDirective = authoritative.fractureTriggered
    ? `\n【引擎仲裁指令】本轮侦探已用铁证/矛盾击穿你的防线（${authoritative.fractureHeadline}），你的回复必须顺着真相事实松口，关键事实需与以下要点一致：${authoritative.reply}`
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

    // Clamp LLM-proposed delta within safe bounded range and blend with authoritative arbiter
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
      guardrailNote: `${useServer ? '服务端' : 'BYOK'}实时 LLM 推理 + 隔离边界校验通过（${suspect.isolatedKnowledgeIds.join('/')}）`,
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
  submission: VerdictSubmission,
  context: {
    fracturesFound: number;
    evidenceUnlocked: number;
    lawyeredCount: number;
    turnsUsed: number;
  },
): VerdictEvaluation {
  const culpritCorrect = submission.culpritId === 'lin_zhiwei';
  const hidingSpotCorrect = submission.hidingSpot === 'thermos_liner';
  const accompliceCorrect = submission.accompliceId === 'zhou_quan';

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

  const summary =
    '完整真相：23:32 陈默为掩盖私租 GPU 日志拧松 UPS 制造停电（非盗窃主谋）；23:41 林知微趁停电用白板临时码 0419 盗走「星曜-IV」并藏入银色保温杯底部防磁夹层，撤离时撞碎马克杯划伤右手并遗落蓝色工牌挂绳；23:46 老周撞见后被林知微谎言与 3 万元转账收买，手动覆盖了 5 分钟走廊监控。';

  return {
    grade,
    score,
    headline,
    culpritCorrect,
    hidingSpotCorrect,
    accompliceCorrect,
    fracturesFound: context.fracturesFound,
    evidenceUnlocked: context.evidenceUnlocked,
    lawyeredCount: context.lawyeredCount,
    turnsUsed: context.turnsUsed,
    summary,
  };
}
