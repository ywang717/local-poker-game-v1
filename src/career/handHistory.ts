import type { Card } from '../game/cards';
import type { ActionRecord } from '../game/gameState';
import type { GameMode } from '../game/rules';
import type { TableLevelId } from './tableLevels';
import type { MatchType } from '../match/matchTypes';

/** True only when the human put their last chips in as a call, never as a raise. */
export function isHumanAllInCall(actions: readonly ActionRecord[], playerId = 'human'): boolean {
  return actions.some((record) => record.playerId === playerId && (record.isAllInCall === true || (record.action === 'call' && record.stackBeforeAction !== undefined && record.amount >= record.stackBeforeAction)));
}

/** Full hand reviews are retained separately from compact lifetime statistics. */
export const HAND_HISTORY_LIMIT = 10_000;
export type HandResult = 'WIN' | 'LOSS' | 'SPLIT' | 'FOLD' | 'PARTIAL_WIN';
export type PotReview = {
  amount: number;
  eligiblePlayerIds?: string[];
  winnerPlayerIds: string[];
  awards: { playerId: string; amount: number }[];
};

export type HandSummary = {
  handId: string;
  /** Sequential number within the table session; absent from legacy records. */
  handNumber?: number;
  /** Absent from legacy cash histories. Tournament chips are never cash profit. */
  matchType?: MatchType;
  tournamentId?: string;
  timestamp: string;
  mode: GameMode;
  tableLevel: TableLevelId;
  tableSize: 2 | 3 | 4 | 5 | 6 | 8 | 9;
  smallBlind: number;
  bigBlind: number;
  dealerSeat: number;
  playerHoleCards: Card[];
  /** The human player ID used in action/pot records; legacy summaries default to human. */
  playerId?: string;
  playerSeat?: number;
  playerPosition?: import('../ai/positionStrategy').DetailedPosition;
  initialPlayerStack?: number;
  effectiveStackBB?: number;
  communityCards: Card[];
  finalCategory: string | null;
  finalPot: number;
  playerContribution: number;
  playerNet: number;
  result: HandResult;
  actionHistory: ActionRecord[];
  /** Names captured at settlement so history remains readable after the table closes. */
  playerNames?: Record<string, string>;
  potResults?: PotReview[];
  /** Uncalled contributions returned separately from competitive pots. */
  refunds?: { playerId: string; amount: number }[];
  allIn?: boolean;
  allInWon?: boolean;
  vpip?: boolean;
  pfr?: boolean;
  threeBet?: boolean;
  threeBetOpportunity?: boolean;
  fourBet?: boolean;
  fourBetOpportunity?: boolean;
  foldPreflop?: boolean;
  allInCall?: boolean;
  sawFlop?: boolean;
  sawTurn?: boolean;
  sawRiver?: boolean;
  trueShowdown?: boolean;
  wonWithoutShowdown?: boolean;
};

/** Compact label for reviews and history lists: `第 N 手`, or a short legacy code. */
export function formatHandLabel(hand: Pick<HandSummary, 'handId' | 'handNumber'>): string {
  if (Number.isSafeInteger(hand.handNumber) && (hand.handNumber ?? 0) > 0) return `第 ${hand.handNumber} 手`;
  if (!hand.handId.startsWith('hand-')) return hand.handId;
  return `#${hand.handId.replace(/-/g, '').slice(-6).toUpperCase()}`;
}

export function appendHandHistory(history: readonly HandSummary[], entry: HandSummary): HandSummary[] {
  return [{
    ...entry,
    playerHoleCards: [...entry.playerHoleCards],
    communityCards: [...entry.communityCards],
    actionHistory: entry.actionHistory.map((record) => ({ ...record })),
    refunds: entry.refunds?.map(refund => ({ ...refund })),
    playerNames: entry.playerNames ? { ...entry.playerNames } : undefined,
    potResults: (entry.potResults ?? []).map((pot) => ({ ...pot, eligiblePlayerIds: pot.eligiblePlayerIds ? [...pot.eligiblePlayerIds] : undefined, winnerPlayerIds: [...pot.winnerPlayerIds], awards: pot.awards.map((award) => ({ ...award })) })),
  }, ...history].slice(0, HAND_HISTORY_LIMIT);
}
