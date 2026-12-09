import type { Card } from '../game/cards';
import type { GameMode } from '../game/rules';

/**
 * A small river blocker score in [-0.2, 0.35]. It rewards holding the ace or
 * king of a possible flush suit (blocking the opponent's nut flush) and
 * penalises bluffing on paired boards or when our hand blocks nothing.
 */
export function riverBlockerScore(holeCards: readonly Card[], board: readonly Card[], _mode?: GameMode): number {
  if (board.length < 5 || holeCards.length < 2) return 0;
  let score = 0;
  const boardRanks = new Set(board.map((card) => card.rank));
  const suitCounts = new Map<string, number>();
  for (const card of board) suitCounts.set(card.suit, (suitCounts.get(card.suit) ?? 0) + 1);
  const flushSuit = [...suitCounts.entries()].find(([, count]) => count >= 3)?.[0];
  if (flushSuit) {
    const hasAce = holeCards.some((card) => card.suit === flushSuit && card.rank === 14);
    const hasKing = holeCards.some((card) => card.suit === flushSuit && card.rank === 13);
    score += hasAce ? 0.28 : hasKing ? 0.16 : -0.06;
  }
  const boardPaired = new Set(board.map((card) => card.rank)).size < board.length;
  if (boardPaired) score -= 0.16;
  // Cards that pair the board / block the opponent's continuing range are less
  // useful as pure bluffs than cards that do not interact with the board.
  const boardPairsHole = holeCards.some((card) => boardRanks.has(card.rank));
  if (boardPairsHole) score -= 0.05;
  const connectedBoard = [...boardRanks].sort((a, b) => a - b).some((rank, index, ranks) => index >= 3 && rank - ranks[index - 3] <= 4);
  const straightBlocker = holeCards.some((card) => card.rank >= 10) && connectedBoard;
  if (straightBlocker) score += 0.08;
  return Math.max(-0.2, Math.min(0.35, score));
}
