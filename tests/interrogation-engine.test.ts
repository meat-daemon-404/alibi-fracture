import { describe, expect, it } from 'vitest';
import { CASE_AUCTION, CASE_LIBRARY, CASE_OBSERVATORY, CASE_SUPERCOMPUTER } from '../src/engine/cases';
import {
  buildIsolatedSystemPrompt,
  evaluateVerdict,
  getSuspect,
  runDeterministicInterrogation,
  validateMemoryIsolation,
} from '../src/engine/interrogation-engine';

describe('alibi-fracture data-driven multi-agent interrogation engine', () => {
  it('enforces strict physical memory isolation per suspect prompt (Case 01)', () => {
    const chen = getSuspect(CASE_OBSERVATORY, 'chen_mo');
    const chenPrompt = buildIsolatedSystemPrompt({
      caseData: CASE_OBSERVATORY,
      suspectId: 'chen_mo',
      message: '你在哪？',
      stance: 'empathy',
      currentMetrics: chen.initialMetrics,
      currentStatus: 'active',
      unlockedEvidenceIds: ['ev_power_log'],
      revealedFractureKeys: [],
      history: [],
      turn: 1,
    });

    expect(chenPrompt).toContain('[T1 ');
    expect(chenPrompt).toContain('[T3 ');
    expect(chenPrompt).not.toContain('[T4 ');
    expect(chenPrompt).not.toContain('防磁夹层');
    expect(chenPrompt).not.toContain('3 万元');
  });

  it('catches and blocks cross-agent memory leaks in live LLM responses', () => {
    // Chen Mo is physically isolated from T5 (防磁夹层) and T7 (3万元)
    const leak = validateMemoryIsolation(
      CASE_OBSERVATORY,
      'chen_mo',
      '我知道林知微把芯片藏在防磁夹层里，还转了3万元给老周！',
    );
    expect(leak.passed).toBe(false);
    expect(leak.leakedTerms).toContain('防磁夹层');
    expect(leak.leakedTerms).toContain('3万元');

    const safe = validateMemoryIsolation(
      CASE_OBSERVATORY,
      'chen_mo',
      '23:39 我从茶水间出来，确实看到林知微抱着个保温杯走向 702。',
    );
    expect(safe.passed).toBe(true);
  });

  it('completes full Case 01 cross-examination fracture chain to Grade S', () => {
    const zhou = getSuspect(CASE_OBSERVATORY, 'zhou_quan');
    const chen = getSuspect(CASE_OBSERVATORY, 'chen_mo');
    const lin = getSuspect(CASE_OBSERVATORY, 'lin_zhiwei');

    const r1 = runDeterministicInterrogation({
      caseData: CASE_OBSERVATORY,
      suspectId: 'zhou_quan',
      message: '23:35 你巡楼在配电间看见陈默了吗？',
      stance: 'empathy',
      currentMetrics: zhou.initialMetrics,
      currentStatus: 'active',
      unlockedEvidenceIds: ['ev_power_log', 'ev_broken_mug', 'ev_code_0419'],
      revealedFractureKeys: [],
      history: [],
      turn: 1,
    });
    expect(r1.fractureTriggered).toBe(true);
    expect(r1.pinnableQuote?.claimTag).toBe('zhou_saw_chen_power_room');

    const r2 = runDeterministicInterrogation({
      caseData: CASE_OBSERVATORY,
      suspectId: 'chen_mo',
      message: '老周亲眼看见你从配电间出来！',
      stance: 'ambush',
      pinnedQuote: {
        id: 'pin-1',
        suspectId: 'zhou_quan',
        suspectName: '老周',
        text: r1.pinnableQuote!.excerpt,
        claimTag: r1.pinnableQuote!.claimTag,
        contradictsSuspect: 'chen_mo',
        turnNumber: 1,
      },
      currentMetrics: chen.initialMetrics,
      currentStatus: 'active',
      unlockedEvidenceIds: ['ev_power_log', 'ev_broken_mug', 'ev_code_0419'],
      revealedFractureKeys: [r1.fractureKey!],
      history: [],
      turn: 2,
    });
    expect(r2.fractureTriggered).toBe(true);
    expect(r2.unlockedEvidenceIds).toContain('ev_usb_mining');
    expect(r2.pinnableQuote?.claimTag).toBe('chen_saw_lin_thermos');

    const r3 = runDeterministicInterrogation({
      caseData: CASE_OBSERVATORY,
      suspectId: 'lin_zhiwei',
      message: '陈默 23:39 看见你抱着保温杯去了 702！',
      stance: 'pressure',
      pinnedQuote: {
        id: 'pin-2',
        suspectId: 'chen_mo',
        suspectName: '陈默',
        text: r2.pinnableQuote!.excerpt,
        claimTag: r2.pinnableQuote!.claimTag,
        contradictsSuspect: 'lin_zhiwei',
        turnNumber: 2,
      },
      currentMetrics: lin.initialMetrics,
      currentStatus: 'active',
      unlockedEvidenceIds: ['ev_power_log', 'ev_broken_mug', 'ev_code_0419', 'ev_usb_mining'],
      revealedFractureKeys: [r1.fractureKey!, r2.fractureKey!],
      history: [],
      turn: 3,
    });
    expect(r3.fractureTriggered).toBe(true);
    expect(r3.unlockedEvidenceIds).toContain('ev_thermos_xray');

    const verdict = evaluateVerdict(
      CASE_OBSERVATORY,
      { culpritId: 'lin_zhiwei', hidingSpot: 'thermos_liner', accompliceId: 'zhou_quan' },
      { fracturesFound: 3, evidenceUnlocked: 6, lawyeredCount: 0, turnsUsed: 4 },
    );
    expect(verdict.grade).toBe('S');
    expect(verdict.score).toBeGreaterThanOrEqual(90);
  });

  it('completes full Case 02 (Auction House) fracture chain with same data-driven engine', () => {
    const akai = getSuspect(CASE_AUCTION, 'a_kai');
    const shen = getSuspect(CASE_AUCTION, 'shen_qingdai');
    const lu = getSuspect(CASE_AUCTION, 'lu_chenzhou');

    // Step 1: Break A Kai with fire log -> unlocks smoke wand + implicates Lu
    const r1 = runDeterministicInterrogation({
      caseData: CASE_AUCTION,
      suspectId: 'a_kai',
      message: '8 秒垂直烟雾曲线根本不是受潮！',
      stance: 'pressure',
      evidenceId: 'au_fire_log',
      currentMetrics: akai.initialMetrics,
      currentStatus: 'active',
      unlockedEvidenceIds: ['au_fire_log', 'au_uv_fake', 'au_access_card'],
      revealedFractureKeys: [],
      history: [],
      turn: 1,
    });
    expect(r1.fractureTriggered).toBe(true);
    expect(r1.unlockedEvidenceIds).toContain('au_smoke_wand');

    // Step 2: Break Shen Qingdai with UV fake pigment -> reveals tube + turpentine clue
    const r2 = runDeterministicInterrogation({
      caseData: CASE_AUCTION,
      suspectId: 'shen_qingdai',
      message: '展柜赝品底边有未干普鲁士蓝，谁用了你的松节油？',
      stance: 'empathy',
      evidenceId: 'au_uv_fake',
      currentMetrics: shen.initialMetrics,
      currentStatus: 'active',
      unlockedEvidenceIds: ['au_fire_log', 'au_uv_fake', 'au_access_card', 'au_smoke_wand'],
      revealedFractureKeys: [r1.fractureKey!],
      history: [],
      turn: 2,
    });
    expect(r2.fractureTriggered).toBe(true);
    expect(r2.pinnableQuote?.claimTag).toBe('shen_saw_lu_tube');

    // Step 3: Cross-examine Lu Chenzhou with Shen's sighting -> unlocks AU-06 umbrella tube warrant
    const r3 = runDeterministicInterrogation({
      caseData: CASE_AUCTION,
      suspectId: 'lu_chenzhou',
      message: '沈青黛亲眼看见你提着铝管伞筒进库房，还用松节油搓蓝渍！',
      stance: 'ambush',
      pinnedQuote: {
        id: 'pin-au-1',
        suspectId: 'shen_qingdai',
        suspectName: '沈青黛',
        text: r2.pinnableQuote!.excerpt,
        claimTag: r2.pinnableQuote!.claimTag,
        contradictsSuspect: 'lu_chenzhou',
        turnNumber: 2,
      },
      currentMetrics: lu.initialMetrics,
      currentStatus: 'active',
      unlockedEvidenceIds: ['au_fire_log', 'au_uv_fake', 'au_access_card', 'au_smoke_wand'],
      revealedFractureKeys: [r1.fractureKey!, r2.fractureKey!],
      history: [],
      turn: 3,
    });
    expect(r3.fractureTriggered).toBe(true);
    expect(r3.unlockedEvidenceIds).toContain('au_umbrella_tube');

    const verdict = evaluateVerdict(
      CASE_AUCTION,
      { culpritId: 'lu_chenzhou', hidingSpot: 'vip_umbrella_tube', accompliceId: 'a_kai' },
      { fracturesFound: 3, evidenceUnlocked: 5, lawyeredCount: 0, turnsUsed: 4 },
    );
    expect(verdict.grade).toBe('S');
    expect(CASE_LIBRARY.length).toBe(3);

    // Quick verification of Case 03 (Supercomputer) S-grade verdict & isolation
    const gu = getSuspect(CASE_SUPERCOMPUTER, 'gu_yan');
    expect(gu.isolatedKnowledgeIds).toContain('T4');
    const c3Verdict = evaluateVerdict(
      CASE_SUPERCOMPUTER,
      { culpritId: 'gu_yan', hidingSpot: 'toolbox_liner', accompliceId: 'xu_zhe' },
      { fracturesFound: 3, evidenceUnlocked: 4, lawyeredCount: 0, turnsUsed: 4 },
    );
    expect(c3Verdict.grade).toBe('S');
  });

  it('never repeats identical fallback replies across consecutive free-form questions', () => {
    const chen = getSuspect(CASE_OBSERVATORY, 'chen_mo');
    const q1 = runDeterministicInterrogation({
      caseData: CASE_OBSERVATORY,
      suspectId: 'chen_mo',
      message: '你今晚看起来特别紧张，为什么心率一直在涨？',
      stance: 'pressure',
      currentMetrics: chen.initialMetrics,
      currentStatus: 'active',
      unlockedEvidenceIds: ['ev_power_log'],
      revealedFractureKeys: [],
      history: [],
      turn: 1,
    });
    const q2 = runDeterministicInterrogation({
      caseData: CASE_OBSERVATORY,
      suspectId: 'chen_mo',
      message: '你有没有偷芯片的利益动机？',
      stance: 'pressure',
      currentMetrics: q1.metricsAfter,
      currentStatus: q1.statusAfter,
      unlockedEvidenceIds: ['ev_power_log'],
      revealedFractureKeys: [],
      history: [
        { id: 'h1', turn: 1, suspectId: 'chen_mo', speaker: 'suspect', text: q1.reply },
      ],
      turn: 2,
    });
    expect(q1.reply).not.toBe(q2.reply);
    expect(q1.reply).toContain('心率');
    expect(q2.reply).toContain('首席硬件工程师');
  });

  it('triggers lawyer meltdown when stress exceeds threshold and trust is depleted', () => {
    const meltdown = runDeterministicInterrogation({
      caseData: CASE_OBSERVATORY,
      suspectId: 'chen_mo',
      message: '少废话，承认是你干的！',
      stance: 'ambush',
      currentMetrics: { calm: 20, trust: 22, stress: 82, bpm: 132 },
      currentStatus: 'active',
      unlockedEvidenceIds: ['ev_power_log'],
      revealedFractureKeys: [],
      history: [],
      turn: 5,
    });
    expect(meltdown.lawyerTriggered).toBe(true);
    expect(meltdown.statusAfter).toBe('lawyered_up');

    const followUp = runDeterministicInterrogation({
      caseData: CASE_OBSERVATORY,
      suspectId: 'chen_mo',
      message: '我们再聊聊',
      stance: 'empathy',
      currentMetrics: meltdown.metricsAfter,
      currentStatus: 'lawyered_up',
      unlockedEvidenceIds: ['ev_power_log'],
      revealedFractureKeys: [],
      history: [],
      turn: 6,
    });
    expect(followUp.statusAfter).toBe('lawyered_up');
    expect(followUp.reply).toContain('律师');
  });

  it('blocks keyword-only fracture exploits when hard evidence or cross-quote is required', () => {
    const akai = getSuspect(CASE_AUCTION, 'a_kai');
    const keywordOnly = runDeterministicInterrogation({
      caseData: CASE_AUCTION,
      suspectId: 'a_kai',
      message: '你是不是收了钱用烟雾测试棒制造误报？',
      stance: 'pressure',
      currentMetrics: akai.initialMetrics,
      currentStatus: 'active',
      unlockedEvidenceIds: ['au_fire_log', 'au_uv_fake', 'au_access_card'],
      revealedFractureKeys: [],
      history: [],
      turn: 1,
    });
    expect(keywordOnly.fractureTriggered).toBe(false);
    expect(keywordOnly.guardrailNote).toContain('证据锁拦截');
    expect(keywordOnly.reply).toContain('AU-01');
    expect(keywordOnly.metricsAfter.stress).toBeGreaterThan(akai.initialMetrics.stress);

    const zhou = getSuspect(CASE_OBSERVATORY, 'zhou_quan');
    const zhouKeywordOnly = runDeterministicInterrogation({
      caseData: CASE_OBSERVATORY,
      suspectId: 'zhou_quan',
      message: '你是不是收了钱删监控？',
      stance: 'pressure',
      currentMetrics: zhou.initialMetrics,
      currentStatus: 'active',
      unlockedEvidenceIds: ['ev_power_log', 'ev_broken_mug', 'ev_code_0419'],
      revealedFractureKeys: [],
      history: [],
      turn: 1,
    });
    expect(zhouKeywordOnly.fractureTriggered).toBe(false);
    expect(zhouKeywordOnly.guardrailNote).toContain('证据锁拦截');
  });
});
