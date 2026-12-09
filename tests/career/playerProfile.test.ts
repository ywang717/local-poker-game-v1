import { describe, expect, it } from 'vitest';
import type { CareerState } from '../../src/career/careerState';
import type { HandStatsFact } from '../../src/career/handStats';
import type { HandSummary } from '../../src/career/handHistory';
import { buildPlayerProfile, profileBaseline } from '../../src/career/playerProfile';
import { buildCoachingReport } from '../../src/career/coaching';

function fact(index: number, overrides: Partial<HandStatsFact> = {}): HandStatsFact {
  return {
    factKey: `f-${index}`, careerId: 'career-1', handId: `hand-${index}`, playerId: 'human', matchType: 'CASH', mode: 'STANDARD', tableLevel: 1, tableSize: 6, seat: 0, dealerSeat: 0,
    position: 'BTN', positionGroup: 'LATE', timestamp: '2026-10-01T00:00:00Z', startingHand: 'AA', bigBlind: 50, initialStack: 5000, effectiveStackBB: 100,
    result: 'WIN', hands: 1, wins: 1, splits: 0, partialWins: 0, losses: 0, playerNet: 100, playerNetBB: 2, finalPot: 200,
    vpip: 0, pfr: 0, foldPreflop: 0, threeBetOpportunity: 0, threeBet: 0, fourBetOpportunity: 0, fourBet: 0, allIn: 0, allInCall: 0,
    sawFlop: 0, sawTurn: 0, sawRiver: 0, showdown: 0, showdownWon: 0, wonWithoutShowdown: 1, showdownNetBB: 0, wonWithoutShowdownNetBB: 2,
    ...overrides,
  };
}

function careerWith(facts: HandStatsFact[], history: HandSummary[] = []): CareerState {
  return { handStats: facts, handHistory: history } as unknown as CareerState;
}

function sampleFacts(count: number, vpipRate: number, pfrRate: number): HandStatsFact[] {
  const vpipCount = Math.round(count * vpipRate);
  const pfrCount = Math.round(count * pfrRate);
  return Array.from({ length: count }, (_, index) => fact(index, {
    vpip: index < vpipCount ? 1 : 0,
    pfr: index < pfrCount ? 1 : 0,
    vpipKnown: true,
    pfrKnown: true,
  }));
}

function postflopHistory(count: number, options: { facingBet?: number; folds?: number } = {}): HandSummary[] {
  return Array.from({ length: count }, (_, index) => ({
    handId: `h-${index}`,
    playerId: 'human',
    matchType: 'CASH',
    mode: 'STANDARD',
    actionHistory: [
      { playerId: 'ai', street: 'FLOP', action: 'bet-to', amount: 50, totalTo: 50, facingBet: false },
      { playerId: 'human', street: 'FLOP', action: index < (options.folds ?? 0) ? 'fold' : 'call', amount: 50, totalTo: 50, facingBet: true },
    ],
  } as unknown as HandSummary));
}

describe('player profile', () => {
  it('classifies tight passive and tight aggressive styles', () => {
    expect(buildPlayerProfile(careerWith(sampleFacts(100, 0.2, 0.1)), 'CASH', 'STANDARD').style).toBe('TIGHT_PASSIVE');
    expect(buildPlayerProfile(careerWith(sampleFacts(100, 0.2, 0.16)), 'CASH', 'STANDARD').style).toBe('TIGHT_AGGRESSIVE');
  });

  it('classifies loose passive and loose aggressive styles', () => {
    expect(buildPlayerProfile(careerWith(sampleFacts(100, 0.42, 0.16)), 'CASH', 'STANDARD').style).toBe('LOOSE_PASSIVE');
    expect(buildPlayerProfile(careerWith(sampleFacts(100, 0.42, 0.32)), 'CASH', 'STANDARD').style).toBe('LOOSE_AGGRESSIVE');
  });

  it('returns UNKNOWN for a small sample but still exposes metrics', () => {
    const profile = buildPlayerProfile(careerWith(sampleFacts(20, 0.4, 0.3)), 'CASH', 'STANDARD');
    expect(profile.style).toBe('UNKNOWN');
    expect(profile.labelZh).toBe('样本不足');
    expect(profile.metrics.vpip).toBeCloseTo(0.4);
    expect(profile.confidence).toBeLessThan(0.2);
  });

  it('derives aggression factor and fold-to-bet from retained postflop actions', () => {
    const history = postflopHistory(20, { folds: 14 });
    const profile = buildPlayerProfile(careerWith(sampleFacts(100, 0.3, 0.2), history), 'CASH', 'STANDARD');
    expect(profile.metrics.foldToPostflopBet).toBeCloseTo(0.7);
    expect(profile.metrics.af).toBeNull();
  });

  it('falls back to legacy hand history when compact facts are absent', () => {
    const history = Array.from({ length: 100 }, (_, index) => ({ handId: `legacy-${index}`, playerId: 'human', mode: 'STANDARD', matchType: 'CASH', vpip: index < 30, pfr: index < 18, actionHistory: [] } as unknown as HandSummary));
    const profile = buildPlayerProfile(careerWith([], history), 'CASH', 'STANDARD');
    expect(profile.sampleHands).toBe(100);
    expect(profile.metrics.vpip).toBeCloseTo(0.3);
    expect(profile.metrics.pfr).toBeCloseTo(0.18);
  });

  it('adjusts baseline thresholds by table size, match type and level', () => {
    expect(profileBaseline('STANDARD', 9).vpip).toBeLessThan(profileBaseline('STANDARD', 2).vpip);
    expect(profileBaseline('STANDARD', 6, 'MINI_TOURNAMENT').vpip).toBeLessThan(profileBaseline('STANDARD', 6, 'CASH').vpip);
    expect(profileBaseline('STANDARD', 6, 'CASH', 5).vpip).toBeLessThan(profileBaseline('STANDARD', 6, 'CASH', 1).vpip);
  });

  it('never reports profitable positions or starting hands as leaks', () => {
    const profile = buildPlayerProfile(careerWith(sampleFacts(100, 0.3, 0.2)), 'CASH', 'STANDARD');
    expect(profile.positionLeaks).toHaveLength(0);
    expect(profile.startingHandLeaks).toHaveLength(0);
  });

  it('does not recommend impossible short-deck starting hands', () => {
    const shortFacts = [
      ...Array.from({ length: 20 }, (_, index) => ({ ...fact(index), mode: 'SHORT_DECK' as const, startingHand: '22', playerNetBB: -2, playerNet: -100 })),
      ...Array.from({ length: 20 }, (_, index) => ({ ...fact(index + 20), mode: 'SHORT_DECK' as const, startingHand: 'A6s', playerNetBB: -2, playerNet: -100 })),
    ];
    const profile = buildPlayerProfile(careerWith(shortFacts), 'CASH', 'SHORT_DECK');
    expect(profile.startingHandLeaks.some((leak) => leak.startingHand === '22')).toBe(false);
    expect(profile.startingHandLeaks.some((leak) => leak.startingHand === 'A6s')).toBe(true);
  });

  it('infers fold-to-3-bet from the pre-flop action line', () => {
    const history = Array.from({ length: 10 }, (_, index) => ({
      handId: `three-${index}`, playerId: 'human', matchType: 'CASH', mode: 'STANDARD', actionHistory: [
        { playerId: 'human', street: 'PRE_FLOP', action: 'raise-to', amount: 30, totalTo: 30 },
        { playerId: 'ai', street: 'PRE_FLOP', action: 'raise-to', amount: 70, totalTo: 90 },
        { playerId: 'human', street: 'PRE_FLOP', action: 'fold', amount: 0, totalTo: 30 },
      ],
    } as unknown as HandSummary));
    const profile = buildPlayerProfile(careerWith(sampleFacts(100, 0.3, 0.2), history), 'CASH', 'STANDARD');
    expect(profile.metrics.foldToThreeBet).toBe(1);
  });

  it('computes post-flop AF from the retained action history', () => {
    const history = Array.from({ length: 10 }, (_, index) => ({
      handId: `af-${index}`, playerId: 'human', matchType: 'CASH', mode: 'STANDARD', actionHistory: [
        { playerId: 'human', street: 'FLOP', action: 'bet-to', amount: 50, totalTo: 50 },
        { playerId: 'human', street: 'TURN', action: index < 6 ? 'raise-to' : 'call', amount: 50, totalTo: 100 },
      ],
    } as unknown as HandSummary));
    const profile = buildPlayerProfile(careerWith(sampleFacts(100, 0.3, 0.2), history), 'CASH', 'STANDARD');
    expect(profile.metrics.af).toBeCloseTo(4);
  });

  it('uses looser reference thresholds for short deck', () => {
    const shortFacts = sampleFacts(100, 0.36, 0.28).map((entry) => ({ ...entry, mode: 'SHORT_DECK' as const }));
    expect(buildPlayerProfile(careerWith(shortFacts, []), 'CASH', 'SHORT_DECK').style).toBe('BALANCED');
  });
});

describe('AI coaching report', () => {
  it('prioritizes overfolding with concrete evidence', () => {
    const profile = buildPlayerProfile(careerWith(sampleFacts(300, 0.34, 0.25), postflopHistory(40, { folds: 30 })), 'CASH', 'STANDARD');
    const report = buildCoachingReport(profile);
    expect(report.insights.length).toBeGreaterThan(0);
    expect(report.insights[0].title).toContain('弃牌');
    expect(report.insights[0].evidence.join(' ')).toContain('75%');
    expect(report.focus.length).toBeGreaterThan(0);
  });

  it('does not overclaim with a tiny sample', () => {
    const report = buildCoachingReport(buildPlayerProfile(careerWith(sampleFacts(10, 0.5, 0.4)), 'CASH', 'STANDARD'));
    expect(report.insights).toHaveLength(1);
    expect(report.insights[0].severity).toBe('INFO');
    expect(report.summary).toContain('10 手');
  });

  it('caps the report at three prioritized insights', () => {
    const profile = buildPlayerProfile(careerWith(sampleFacts(400, 0.5, 0.1), postflopHistory(50, { folds: 40 })), 'CASH', 'STANDARD');
    const report = buildCoachingReport(profile);
    expect(report.insights.length).toBeLessThanOrEqual(3);
    expect(report.insights.map((insight) => insight.severity)).toContain('HIGH');
  });
});
