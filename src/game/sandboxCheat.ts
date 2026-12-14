import type { Card } from './cards';
import type { GameState } from './gameState';

/** Only accepted in the local settings sandbox. */
export const SANDBOX_WIN_CODE = 'wyhgood';

const ROYAL_RANKS = [14, 13, 12, 11, 10] as const;

function key(card: Card): string { return `${card.rank}:${card.suit}`; }

function pickDistinct(cards: readonly Card[], count: number, excludedRanks: ReadonlySet<number>, used: Set<string>): Card[] {
  const picked: Card[] = [];
  const ranks = new Set<number>();
  for (const card of [...cards].sort((a, b) => a.rank - b.rank || a.suit.localeCompare(b.suit))) {
    if (picked.length >= count) break;
    if (used.has(key(card)) || excludedRanks.has(card.rank) || ranks.has(card.rank)) continue;
    picked.push(card); ranks.add(card.rank); used.add(key(card));
  }
  return picked;
}

/**
 * Fill only the not-yet-revealed community-card slots. Hole cards are never
 * touched. Prefer a unique royal/quads for the human, then a shared nut board.
 */
export function rigUnrevealedBoard(state: GameState): void {
  if (!state.sandboxWinAll) return;
  const human = state.players.find((player) => player.isHuman && !player.folded);
  if (!human || human.holeCards.length !== 2) return;
  const base = state.deckIndex;
  if (state.deck.length - base < 8) return;
  const holes = new Set(state.players.flatMap((player) => player.holeCards.map(key)));
  const available = state.deck.slice(base).filter((card) => !holes.has(key(card)));
  let board: Card[] | null = null;

  // 1. Human royal flush using one or two royal hole cards + board cards.
  for (const suit of ['spades', 'hearts', 'diamonds', 'clubs'] as const) {
    const humanRoyal = human.holeCards.filter((card) => card.suit === suit && ROYAL_RANKS.includes(card.rank as (typeof ROYAL_RANKS)[number]));
    if (humanRoyal.length === 0) continue;
    const needed = ROYAL_RANKS.filter((rank) => !humanRoyal.some((card) => card.rank === rank));
    const royalCards = needed.map((rank) => available.find((card) => card.rank === rank && card.suit === suit)).filter((card): card is Card => Boolean(card));
    if (royalCards.length !== needed.length) continue;
    const used = new Set(royalCards.map(key));
    const extras = pickDistinct(available, 5 - royalCards.length, new Set<number>(), used);
    if (extras.length !== 5 - royalCards.length) continue;
    board = [...royalCards, ...extras];
    break;
  }

  // 2. Human four of a kind (one hole rank + three board, or two + two).
  if (!board) {
    for (const hole of human.holeCards) {
      const need = human.holeCards.filter((card) => card.rank === hole.rank).length === 2 ? 2 : 3;
      const rankCards = available.filter((card) => card.rank === hole.rank).slice(0, need);
      if (rankCards.length < need) continue;
      const used = new Set(rankCards.map(key));
      const extras = pickDistinct(available, 5 - need, new Set([hole.rank]), used);
      if (extras.length !== 5 - need) continue;
      board = [...rankCards, ...extras];
      break;
    }
  }

  // 3. Shared nut board: royal flush or four of a kind for everyone.
  if (!board) {
    for (const suit of ['spades', 'hearts', 'diamonds', 'clubs'] as const) {
      const royal = ROYAL_RANKS.map((rank) => available.find((card) => card.rank === rank && card.suit === suit));
      if (royal.every(Boolean)) { board = royal as Card[]; break; }
    }
  }
  if (!board) {
    for (let rank = 14; rank >= 6; rank -= 1) {
      const rankCards = available.filter((card) => card.rank === rank).slice(0, 4);
      if (rankCards.length < 4) continue;
      const used = new Set(rankCards.map(key));
      const extras = pickDistinct(available, 1, new Set([rank]), used);
      if (extras.length !== 1) continue;
      board = [...rankCards, ...extras];
      break;
    }
  }
  if (!board) return;

  // Replace only the future board slots, keeping burn cards and all hole cards.
  const future = state.deck.slice(base);
  const chosen = new Set(board.map(key));
  const remaining = future.filter((card) => !chosen.has(key(card)));
  const positions = [1, 2, 3, 5, 7];
  const nextFuture: (Card | undefined)[] = new Array(future.length).fill(undefined);
  positions.forEach((position, index) => { nextFuture[position] = board![index]; });
  let cursor = 0;
  for (let index = 0; index < nextFuture.length; index += 1) {
    if (!nextFuture[index]) {
      nextFuture[index] = remaining[cursor];
      cursor += 1;
    }
  }
  if (cursor !== remaining.length || nextFuture.some((card) => !card)) return;
  state.deck = [...state.deck.slice(0, base), ...(nextFuture as Card[])];
}
