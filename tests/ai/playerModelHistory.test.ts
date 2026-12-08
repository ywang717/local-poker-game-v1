import { describe, expect, it } from 'vitest';
import { buildPlayerModels, createPlayerModel, recordObservedAction } from '../../src/ai/playerModel';
import type { HandSummary } from '../../src/career/handHistory';

const PLAYERS = ['human', 'ai-1', 'ai-2', 'ai-3', 'ai-4', 'ai-5'] as const;

function actionsFor(handIndex: number) {
  return Array.from({ length: 24 }, (_, index) => {
    const aggressive = index % 4 === 0;
    return {
      playerId: PLAYERS[(index + handIndex) % PLAYERS.length],
      street: index < 8 ? 'PRE_FLOP' as const : index < 14 ? 'FLOP' as const : index < 19 ? 'TURN' as const : 'RIVER' as const,
      action: aggressive ? (index % 8 === 0 ? 'raise-to' as const : 'bet-to' as const) : index % 3 === 0 ? 'fold' as const : index % 3 === 1 ? 'call' as const : 'check' as const,
      amount: 100 + index,
      totalTo: 200,
      stackBeforeAction: 5_000,
      previousBet: 50,
      increase: aggressive ? 150 : 0,
      isAllInCall: false,
      isAggressiveRaise: aggressive,
      facingBet: index % 2 === 0,
      isFullRaise: aggressive,
      raiseOpportunity: true,
      isThreeBet: index === 4,
      isFourBet: index === 8,
      facingOpen: index === 2,
      facingThreeBet: index === 6,
    };
  });
}

function historyOf(count: number): HandSummary[] {
  // Real career history is stored newest-first; `buildPlayerModels` walks it
  // backwards to replay the oldest hand first.
  return (Array.from({ length: count }, (_, index) => ({
    handId: `hand-${index}`,
    timestamp: '2026-10-26T00:00:00.000Z',
    mode: 'STANDARD',
    tableLevel: 3,
    tableSize: 6,
    smallBlind: 25,
    bigBlind: 50,
    dealerSeat: 0,
    playerHoleCards: [],
    communityCards: [],
    finalCategory: null,
    finalPot: 1_200 + index,
    playerContribution: 200,
    playerNet: 0,
    result: 'LOSS',
    actionHistory: actionsFor(index),
  })) as unknown as HandSummary[]).reverse();
}

/** Reference implementation of the previous (slow) replay to prove behaviour is unchanged. */
function referenceModels(history: readonly HandSummary[]): Record<string, ReturnType<typeof createPlayerModel>> {
  const models: Record<string, ReturnType<typeof createPlayerModel>> = {};
  for (const hand of history) {
    for (const [index, action] of hand.actionHistory.entries()) {
      const current = models[action.playerId] ?? createPlayerModel();
      const priorStreetAggression = hand.actionHistory.slice(0, index).some((previous) => previous.street === action.street
        && previous.playerId !== action.playerId
        && (previous.isAggressiveRaise ?? (previous.action === 'bet-to' || previous.action === 'raise-to' || previous.action === 'all-in' && !previous.isAllInCall)));
      models[action.playerId] = recordObservedAction(current, {
        ...action,
        handId: hand.handId,
        facingBet: action.facingBet ?? (action.street === 'PRE_FLOP' ? action.action === 'fold' || priorStreetAggression : priorStreetAggression),
        potAmount: hand.finalPot,
      });
    }
  }
  return models;
}

describe('player model history replay', () => {
  it('matches the reference observation counters exactly', () => {
    const history = historyOf(120);
    const built = buildPlayerModels(history);
    const reference = referenceModels(history);
    expect(Object.keys(built).sort()).toEqual(Object.keys(reference).sort());
    const numericKeys = [
      'handsObserved', 'vpipHands', 'pfrHands', 'threeBetCount', 'threeBetOpportunities',
      'fourBetCount', 'fourBetOpportunities', 'foldToThreeBetCount', 'foldToThreeBetOpportunities',
      'raiseSizingSamples', 'raiseSizingSum', 'facedBetCount', 'foldToBetCount', 'totalActions',
    ] as const;
    for (const playerId of Object.keys(reference)) {
      for (const key of numericKeys) {
        const received = built[playerId][key]; const expected = reference[playerId][key];
        if (key === 'raiseSizingSum') expect(received, `${playerId}.${key}`).toBeCloseTo(expected, 9);
        else expect(received, `${playerId}.${key}`).toBe(expected);
      }
    }
  });

  it('keeps recent actions in chronological order and bounded to 50 entries', () => {
    const history = historyOf(4);
    const models = buildPlayerModels(history);
    for (const model of Object.values(models)) {
      expect(model.recentActions.length).toBeLessThanOrEqual(50);
      const handOrder = model.recentActions.map((record) => Number(record.handId!.replace('hand-', '')));
      expect(handOrder).toEqual([...handOrder].sort((left, right) => left - right));
      expect(model.recentActions.at(-1)?.handId).toBe('hand-3');
    }
  });

  it('replays a 10,000-hand career without quadratic slowdown', () => {
    const history = historyOf(10_000);
    const started = performance.now();
    const models = buildPlayerModels(history);
    const elapsed = performance.now() - started;
    expect(Object.keys(models)).toHaveLength(PLAYERS.length);
    // The old implementation needed ~4s on a laptop; an O(n) pass needs ~50ms.
    // 1.5s leaves a wide margin for slower CI machines while still catching a
    // regression back to quadratic behaviour.
    expect(elapsed).toBeLessThan(1_500);
  });
});
