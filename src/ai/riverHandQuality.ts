import type { Card } from '../game/cards';
import { compareEvaluations, evaluateHand } from '../game/handEvaluator';
import type { GameMode } from '../game/rules';

export type RiverHandTier = 'AIR' | 'MARGINAL' | 'TWO_PAIR' | 'STRONG_NON_NUT' | 'NUT';

export type RiverHandQuality =
  | 'AIR'
  | 'BOARD_ONLY_PAIR'
  | 'BOARD_ONLY_HAND'
  | 'WEAK_PAIR'
  | 'MIDDLE_PAIR'
  | 'TOP_PAIR_WEAK_KICKER'
  | 'TOP_PAIR_GOOD_KICKER'
  | 'OVERPAIR'
  | 'TWO_PAIR_PLUS';

/** Classify a completed five-card board using only the hero's cards and board. */
function nutFlush(holeCards: readonly Card[], board: readonly Card[]): boolean {
  const suitCounts = new Map<string, number>();
  for (const card of board) suitCounts.set(card.suit, (suitCounts.get(card.suit) ?? 0) + 1);
  const flushSuit = [...suitCounts.entries()].find(([, count]) => count >= 3)?.[0];
  return Boolean(flushSuit && holeCards.some((card) => card.suit === flushSuit && card.rank === 14));
}

/** Distinguishes ordinary two pair, strong non-nut hands and nut hands for river sizing. */
export function classifyRiverTier(holeCards: readonly Card[], board: readonly Card[], mode: GameMode): RiverHandTier {
  const quality = classifyRiverHand(holeCards, board, mode);
  if (quality === 'AIR') return 'AIR';
  if (quality === 'TWO_PAIR_PLUS') {
    const evaluation = evaluateHand(holeCards, board, mode);
    if (evaluation.category === 'TWO_PAIR') return 'TWO_PAIR';
    if (['ROYAL_FLUSH', 'STRAIGHT_FLUSH', 'FOUR_OF_A_KIND'].includes(evaluation.category)) return 'NUT';
    if (evaluation.category === 'FLUSH') return nutFlush(holeCards, board) ? 'NUT' : 'STRONG_NON_NUT';
    if (evaluation.category === 'STRAIGHT') return evaluation.rankVector[0] === 14 ? 'NUT' : 'STRONG_NON_NUT';
    if (evaluation.category === 'FULL_HOUSE') return evaluation.rankVector[0] >= 13 ? 'NUT' : 'STRONG_NON_NUT';
    if (evaluation.category === 'THREE_OF_A_KIND') return evaluation.rankVector[0] === 14 ? 'NUT' : 'STRONG_NON_NUT';
    return 'STRONG_NON_NUT';
  }
  return 'MARGINAL';
}

export function classifyRiverHand(
  holeCards: readonly Card[],
  board: readonly Card[],
  mode: GameMode,
): RiverHandQuality {
  if (board.length !== 5) throw new RangeError('River hand quality requires five community cards');
  const evaluation = evaluateHand(holeCards, board, mode);
  if (evaluation.category === 'HIGH_CARD') return 'AIR';
  const boardEvaluation = evaluateHand([], board, mode);
  if (compareEvaluations(evaluation, boardEvaluation, mode) === 0) {
    return evaluation.category === 'ONE_PAIR' ? 'BOARD_ONLY_PAIR' : 'BOARD_ONLY_HAND';
  }
  if (evaluation.category !== 'ONE_PAIR') return 'TWO_PAIR_PLUS';

  const pairRank = (evaluation.rankVector[0] ?? 0) as Card['rank'];
  const boardRanks = [...new Set(board.map((card) => card.rank))].sort((left, right) => right - left);
  const pairPosition = boardRanks.indexOf(pairRank);
  const privatePairCards = holeCards.filter((card) => card.rank === pairRank);
  if (privatePairCards.length === 2) {
    if (pairRank > boardRanks[0]) return 'OVERPAIR';
    return pairPosition === 1 ? 'MIDDLE_PAIR' : 'WEAK_PAIR';
  }
  if (privatePairCards.length === 0) return 'BOARD_ONLY_PAIR';
  if (pairPosition === 0) {
    const kicker = Math.max(...holeCards.filter((card) => card.rank !== pairRank).map((card) => card.rank));
    return kicker >= 12 ? 'TOP_PAIR_GOOD_KICKER' : 'TOP_PAIR_WEAK_KICKER';
  }
  return pairPosition === 1 ? 'MIDDLE_PAIR' : 'WEAK_PAIR';
}
