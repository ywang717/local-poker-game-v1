import type { Card } from '../game/cards';
import type { PublicTableContext } from './publicContext';
import { normalizeHandClass, weightedPreflopRange, type PreflopSituation } from './preflopStrategy';
import { readOpponent } from './opponentRead';

export type OpponentRange = ReadonlyMap<string, number>;

function preflopSituationFor(context: PublicTableContext, playerId: string): PreflopSituation {
  const preflopActions = context.actionHistory.filter((entry) => entry.street === 'PRE_FLOP' && !entry.isBlind);
  const last = [...preflopActions].reverse().find((entry) => entry.playerId === playerId);
  if (!last) return 'UNOPENED';
  if (last.action === 'raise-to' || last.action === 'bet-to' || last.action === 'all-in') {
    const raisesBefore = preflopActions
      .slice(0, preflopActions.lastIndexOf(last))
      .filter((entry) => entry.isAggressiveRaise ?? (entry.action === 'raise-to' || entry.action === 'bet-to' || entry.action === 'all-in' && !entry.isAllInCall)).length;
    return raisesBefore === 0 ? 'UNOPENED' : raisesBefore === 1 ? 'FACING_OPEN' : 'FACING_3BET';
  }
  // A call or blind check is a defended range, slightly wider than an open.
  return 'FACING_OPEN';
}

/**
 * Public-information-only opponent ranges used by the post-flop equity
 * sampler. The return array is aligned with `context.opponents`; folded seats
 * and unknown players get `undefined` so the sampler falls back to uniform.
 */
export function buildOpponentRanges(context: PublicTableContext): (OpponentRange | undefined)[] {
  return context.opponents.map((opponent) => {
    if (opponent.folded) return undefined;
    const position = opponent.detailedPosition ?? 'MP';
    const range = weightedPreflopRange({
      mode: context.mode,
      difficulty: 3,
      position: position as never,
      situation: preflopSituationFor(context, opponent.id),
    });
    const weights = new Map(range.classes.map((entry) => [entry.notation, entry.weight]));
    const read = readOpponent(context, opponent.id);
    if (read.confidence > 0.25) {
      // A loose opponent is more likely to hold the lower classes; a tight one
      // keeps the premium part of the range. This is a bounded reweighting, not
      // an attempt to reconstruct hidden cards.
      const looseness = Math.max(-0.25, Math.min(0.3, (read.vpip - 0.28) * 0.8));
      for (const [notation, weight] of weights) {
        const premium = notation.length === 2 || notation.endsWith('s');
        weights.set(notation, Math.max(0, Math.min(1, weight * (1 + looseness * (premium ? 0.25 : 1)))));
      }
    }
    return weights;
  });
}

function pickIndex(length: number, random: () => number): number {
  if (length <= 0) return -1;
  const value = random();
  const safe = Number.isFinite(value) ? Math.max(0, Math.min(0.999999, value)) : 0.5;
  return Math.floor(safe * length);
}

/**
 * Draw two cards weighted by the class range. Retries up to `attempts` times
 * and falls back to uniform sampling, so a malformed/empty range can never
 * stall a decision or throw.
 */
export function drawWeightedHoleCards(
  remaining: Card[],
  range: OpponentRange,
  mode: PublicTableContext['mode'],
  random: () => number,
  attempts = 12,
): Card[] {
  const rankFor: Record<string, number> = { A: 14, K: 13, Q: 12, J: 11, T: 10, '9': 9, '8': 8, '7': 7, '6': 6, '5': 5, '4': 4, '3': 3, '2': 2 };
  const entries = [...range.entries()]
    .filter(([notation, weight]) => weight > 0 && notation.length >= 2 && rankFor[notation[0]] !== undefined && rankFor[notation[1]] !== undefined)
    .map(([notation, weight]) => ({
      notation,
      weight,
      // Weight per class already represents range frequency; combo counts keep
      // pairs (6), suited (4) and offsuit (12) on the right scale.
      weightedCombos: weight * (notation.length === 2 ? 6 : notation.endsWith('s') ? 4 : 12),
    }));
  if (entries.length === 0) {
    const firstIndex = pickIndex(remaining.length, random);
    const first = remaining.splice(firstIndex, 1)[0];
    const secondIndex = pickIndex(remaining.length, random);
    return [first, remaining.splice(secondIndex, 1)[0]];
  }
  const totalWeight = entries.reduce((sum, entry) => sum + entry.weightedCombos, 0);
  for (let attempt = 0; attempt < Math.max(1, attempts); attempt += 1) {
    let roll = Math.max(0, Math.min(0.999999, random())) * totalWeight;
    let selected = entries[entries.length - 1];
    for (const entry of entries) {
      roll -= entry.weightedCombos;
      if (roll <= 0) { selected = entry; break; }
    }
    const pair = cardsForClass(selected.notation, remaining, random, rankFor);
    if (pair) {
      const [first, second] = pair;
      remaining.splice(remaining.indexOf(first), 1);
      remaining.splice(remaining.indexOf(second), 1);
      return [first, second];
    }
  }
  // A malformed/blocked range must never stall a decision: fall back to two
  // distinct cards from the remaining deck.
  const firstIndex = pickIndex(remaining.length, random);
  const first = remaining.splice(firstIndex, 1)[0];
  const secondIndex = pickIndex(remaining.length, random);
  return [first, remaining.splice(secondIndex, 1)[0]];
}

function cardsForClass(notation: string, remaining: readonly Card[], random: () => number, rankFor: Record<string, number>): Card[] | null {
  const high = rankFor[notation[0]];
  const low = rankFor[notation[1]];
  if (high === undefined || low === undefined) return null;
  if (notation.length === 2) {
    const same = remaining.filter((card) => card.rank === high);
    if (same.length < 2) return null;
    const firstIndex = pickIndex(same.length, random);
    const first = same[firstIndex];
    const rest = same.filter((card) => card.id !== first.id);
    if (rest.length === 0) return null;
    return [first, rest[pickIndex(rest.length, random)]];
  }
  const suited = notation.endsWith('s');
  const highCards = remaining.filter((card) => card.rank === high);
  const lowCards = remaining.filter((card) => card.rank === low);
  if (highCards.length === 0 || lowCards.length === 0) return null;
  if (suited) {
    const suits = [...new Set(highCards.map((card) => card.suit))].filter((suit) => lowCards.some((card) => card.suit === suit));
    if (suits.length === 0) return null;
    const suit = suits[pickIndex(suits.length, random)];
    return [highCards.find((card) => card.suit === suit)!, lowCards.find((card) => card.suit === suit)!];
  }
  const first = highCards[pickIndex(highCards.length, random)];
  const rest = lowCards.filter((card) => card.suit !== first.suit);
  if (rest.length === 0) return null;
  return [first, rest[pickIndex(rest.length, random)]];
}
