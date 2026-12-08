import { describe, expect, it } from 'vitest';
import { buildOpponentRanges, drawWeightedHoleCards } from '../../src/ai/rangeEquity';
import { createDeck } from '../../src/game/cards';
import { createTable, startHand } from '../../src/game/gameEngine';
import { toPublicContext } from '../../src/ai/publicContext';
import { normalizeHandClass } from '../../src/ai/preflopStrategy';

function tableContext() {
  const table = createTable({
    mode: 'STANDARD', tableSize: 6, smallBlind: 5, bigBlind: 10, dealerSeat: 0,
    players: Array.from({ length: 6 }, (_, seat) => ({ id: seat === 0 ? 'ai' : `p${seat}`, name: `P${seat}`, seat, stack: 1_000, isHuman: false })),
  });
  const state = startHand(table, createDeck('STANDARD'));
  state.actionHistory.push({ playerId: 'p1', street: 'PRE_FLOP', action: 'raise-to', amount: 30, totalTo: 30 });
  state.actionHistory.push({ playerId: 'p2', street: 'PRE_FLOP', action: 'call', amount: 30, totalTo: 30 });
  return toPublicContext(state, 'ai');
}

describe('public opponent ranges', () => {
  it('builds one weighted range per live opponent and keeps the strongest class on top', () => {
    const context = tableContext();
    const ranges = buildOpponentRanges(context);
    expect(ranges).toHaveLength(context.opponents.length);
    const raiserRange = ranges.find((range) => range?.has('AA'));
    expect(raiserRange).toBeDefined();
    expect(raiserRange!.get('AA')!).toBeGreaterThan(raiserRange!.get('72o') ?? 0);
    expect(ranges.every((range) => !range || range.size > 40)).toBe(true);
  });

  it('draws only the requested class and never corrupts the remaining deck', () => {
    const deck = createDeck('STANDARD');
    const range = new Map([['AA', 1]]);
    const drawn = drawWeightedHoleCards([...deck], range, 'STANDARD', () => 0.37, 20);
    expect(drawn).toHaveLength(2);
    expect(normalizeHandClass(drawn, 'STANDARD').notation).toBe('AA');
    expect(new Set(drawn.map((card) => card.id)).size).toBe(2);
  });

  it('is deterministic for the same random stream and falls back instead of throwing', () => {
    const deck = createDeck('STANDARD');
    const range = new Map([['AA', 1]]);
    const first = drawWeightedHoleCards([...deck], range, 'STANDARD', () => 0.1, 1);
    const second = drawWeightedHoleCards([...deck], range, 'STANDARD', () => 0.1, 1);
    expect(first.map((card) => card.id)).toEqual(second.map((card) => card.id));
    const empty = drawWeightedHoleCards([...deck], new Map(), 'STANDARD', () => 0.5, 1);
    expect(empty).toHaveLength(2);
  });
});
