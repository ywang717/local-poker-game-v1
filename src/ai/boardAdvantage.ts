import type { Card } from '../game/cards';
import type { GameMode } from '../game/rules';
import { boardFeatures } from './postflopStrategyV2';

/**
 * Heuristic range advantage for the pre-flop aggressor. Positive numbers mean
 * the raiser's range connects better with this board (more small c-bets);
 * negative numbers mean the caller has the nut/range advantage (more checks
 * and polarised bets).
 */
export function rangeAdvantage(input: {
  board: readonly Card[];
  aggressorPosition?: string;
  opponentCount?: number;
  mode?: GameMode;
}): number {
  const { board } = input;
  if (board.length < 3) return 0;
  const features = boardFeatures(board);
  const highCards = board.filter((card) => card.rank >= 12).length;
  const lowCards = board.filter((card) => card.rank <= 9).length;
  const lateAggressor = ['CO', 'BTN', 'SB', 'HEADS_UP'].includes(input.aggressorPosition ?? '');
  let score = (highCards - lowCards) * 0.035;
  if (lateAggressor) score += 0.08;
  if (features.highCardHeavy) score += 0.06;
  if (features.paired) score += 0.05;
  if (features.connected) score -= 0.10;
  if (features.monotone) score -= 0.04;
  score -= Math.max(0, (input.opponentCount ?? 1) - 1) * 0.03;
  return Math.max(-0.25, Math.min(0.25, score));
}
