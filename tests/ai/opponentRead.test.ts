import { describe, expect, it } from 'vitest';
import { averageOpponentRead, bluffFrequencyMultiplier, readOpponent } from '../../src/ai/opponentRead';
import { createPlayerModel, type PlayerModel } from '../../src/ai/playerModel';
import type { PublicTableContext } from '../../src/ai/publicContext';

function observed(hands: number, vpipHands: number, pfrHands: number, threeBetCount = 0, threeBetOpportunities = 0, foldThreeBet = 0, foldThreeBetOpportunities = 0, facedBet = 0, foldToBet = 0): PlayerModel {
  return {
    ...createPlayerModel(),
    handsObserved: hands,
    vpipHands,
    pfrHands,
    threeBetCount,
    threeBetOpportunities,
    foldToThreeBetCount: foldThreeBet,
    foldToThreeBetOpportunities: foldThreeBetOpportunities,
    facedBetCount: facedBet,
    foldToBetCount: foldToBet,
  };
}

function context(models: Record<string, PlayerModel>): PublicTableContext {
  const opponents = Object.keys(models).map((id, index) => ({
    id, name: id, seat: index + 1, stack: 1_000, streetContribution: 0, handContribution: 0,
    folded: false, allIn: false, hasActedStreet: false, status: 'ACTIVE' as const,
    detailedPosition: 'MP' as const,
  }));
  return {
    aiPlayerId: 'ai', aiSeat: 0, mode: 'STANDARD', tableSize: 6, street: 'FLOP',
    dealerSeat: 0, smallBlindSeat: 1, bigBlindSeat: 2, actingSeat: 0, smallBlind: 5, bigBlind: 10,
    currentBet: 0, lastFullRaise: 10, potAmount: 100, toCall: 0, position: 'MIDDLE',
    communityCards: [], self: { id: 'ai', name: 'AI', seat: 0, stack: 1_000, streetContribution: 0, handContribution: 0, folded: false, allIn: false, hasActedStreet: false, status: 'ACTIVE', holeCards: [] },
    players: [], opponents, sidePots: [], actionHistory: [], legalActions: [], opponentModels: models,
  } as unknown as PublicTableContext;
}

describe('public opponent reads', () => {
  it('shrinks a tiny sample toward the population prior', () => {
    const oneHand = readOpponent(context({ v: observed(1, 1, 1) }), 'v');
    expect(oneHand.vpip).toBeGreaterThan(0.25);
    expect(oneHand.vpip).toBeLessThan(0.4);
    expect(oneHand.confidence).toBeLessThan(0.1);
  });

  it('converges toward observed frequencies with enough hands', () => {
    const read = readOpponent(context({ v: observed(100, 60, 12, 2, 40, 20, 40, 50, 15) }), 'v');
    expect(read.vpip).toBeGreaterThan(0.4);
    expect(read.pfr).toBeLessThan(0.2);
    expect(read.threeBet).toBeGreaterThan(0.05);
    expect(read.foldToThreeBet).toBeLessThan(0.55);
    expect(read.foldToBet).toBeLessThan(0.4);
    expect(read.confidence).toBe(1);
    expect(read.style).toBe('CALLING_STATION');
  });

  it('returns a neutral prior when no model exists and aggregates the table', () => {
    const empty = readOpponent(context({}), 'missing');
    expect(empty.confidence).toBe(0);
    expect(empty.style).toBe('UNKNOWN');
    const aggressive = observed(80, 40, 32, 18, 40, 12, 40, 30, 20);
    const passive = observed(80, 20, 10, 2, 40, 30, 40, 30, 8);
    const table = averageOpponentRead(context({ a: aggressive, b: passive }));
    expect(table.handsObserved).toBe(80);
    expect(table.vpip).toBeGreaterThan(0.2);
    expect(table.vpip).toBeLessThan(0.4);
  });

  it('suppresses bluffs against a calling station but not against a folder', () => {
    const station = bluffFrequencyMultiplier(context({ v: observed(80, 50, 12, 2, 40, 10, 40, 30, 5) }));
    const folder = bluffFrequencyMultiplier(context({ v: observed(80, 15, 12, 2, 40, 30, 40, 30, 28) }));
    expect(station).toBeLessThan(1);
    expect(folder).toBeGreaterThan(1);
  });
});
