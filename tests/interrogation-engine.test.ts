import { describe, expect, it } from 'vitest';
import { SUSPECT_MAP, TRUTH_GRAPH } from '../src/engine/case-data';
import {
  buildIsolatedSystemPrompt,
  evaluateVerdict,
  runDeterministicInterrogation,
} from '../src/engine/interrogation-engine';

describe('alibi-fracture multi-agent interrogation engine', () => {
  it('enforces strict physical memory isolation per suspect prompt', () => {
    const chenPrompt = buildIsolatedSystemPrompt({
      suspectId: 'chen_mo',
      message: '你在哪？',
      stance: 'empathy',
      currentMetrics: SUSPECT_MAP.chen_mo.initialMetrics,
      currentStatus: 'active',
      unlockedEvidenceIds: ['ev_power_log'],
      revealedFractureKeys: [],
      history: [],
      turn: 1,
    });

    // Chen Mo knows T1, T2, T3, and MUST NOT see T4/T5/T6/T7/T8 details
    expect(chenPrompt).toContain('[T1 ');
    expect(chenPrompt).toContain('[T3 ');
    expect(chenPrompt).not.toContain('[T4 ');
    expect(chenPrompt).not.toContain('防磁夹层');
    expect(chenPrompt).not.toContain('3 万元');

    const isolatedIds = TRUTH_GRAPH.filter((n) => !n.knownBy.includes('chen_mo')).map((n) => n.id);
    expect(isolatedIds).toEqual(['T4', 'T5', 'T6', 'T7', 'T8']);
  });

  it('completes the full cross-examination fracture chain to S-grade verdict', () => {
    // Step 1: Ask Zhou Quan about patrol -> unlocks pinnable quote about Chen Mo
    const r1 = runDeterministicInterrogation({
      suspectId: 'zhou_quan',
      message: '23:35 你巡楼在配电间看见陈默了吗？',
      stance: 'empathy',
      currentMetrics: SUSPECT_MAP.zhou_quan.initialMetrics,
      currentStatus: 'active',
      unlockedEvidenceIds: ['ev_power_log', 'ev_broken_mug', 'ev_code_0419'],
      revealedFractureKeys: [],
      history: [],
      turn: 1,
    });
    expect(r1.fractureTriggered).toBe(true);
    expect(r1.pinnableQuote?.claimTag).toBe('zhou_saw_chen_power_room');

    // Step 2: Cross-examine Chen Mo with Zhou's pinned quote -> unlocks EV-04 + Lin thermos sighting quote
    const r2 = runDeterministicInterrogation({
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
      currentMetrics: SUSPECT_MAP.chen_mo.initialMetrics,
      currentStatus: 'active',
      unlockedEvidenceIds: ['ev_power_log', 'ev_broken_mug', 'ev_code_0419'],
      revealedFractureKeys: [r1.fractureKey!],
      history: [],
      turn: 2,
    });
    expect(r2.fractureTriggered).toBe(true);
    expect(r2.unlockedEvidenceIds).toContain('ev_usb_mining');
    expect(r2.pinnableQuote?.claimTag).toBe('chen_saw_lin_thermos');

    // Step 3: Cross-examine Lin Zhiwei with Chen Mo's thermos quote -> unlocks EV-07 X-ray warrant
    const r3 = runDeterministicInterrogation({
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
      currentMetrics: SUSPECT_MAP.lin_zhiwei.initialMetrics,
      currentStatus: 'active',
      unlockedEvidenceIds: ['ev_power_log', 'ev_broken_mug', 'ev_code_0419', 'ev_usb_mining'],
      revealedFractureKeys: [r1.fractureKey!, r2.fractureKey!],
      history: [],
      turn: 3,
    });
    expect(r3.fractureTriggered).toBe(true);
    expect(r3.unlockedEvidenceIds).toContain('ev_thermos_xray');

    // Step 4: Evaluate final verdict -> Grade S
    const verdict = evaluateVerdict(
      {
        culpritId: 'lin_zhiwei',
        hidingSpot: 'thermos_liner',
        accompliceId: 'zhou_quan',
      },
      {
        fracturesFound: 3,
        evidenceUnlocked: 6,
        lawyeredCount: 0,
        turnsUsed: 4,
      },
    );
    expect(verdict.grade).toBe('S');
    expect(verdict.score).toBeGreaterThanOrEqual(90);
  });

  it('triggers lawyer meltdown when stress exceeds threshold and trust is depleted', () => {
    const meltdown = runDeterministicInterrogation({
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

    // Subsequent interrogation must remain locked
    const followUp = runDeterministicInterrogation({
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
});
