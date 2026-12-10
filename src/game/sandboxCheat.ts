import type { SettlementResult } from './settlement';

/** Only accepted in the local settings sandbox. */
export const SANDBOX_WIN_CODE = 'wyhgood';

/**
 * Keep the real cards/evaluations untouched but award every competitive pot
 * to the human. Refunds and chip conservation are preserved by the caller.
 */
export function forceSettlementWinner(result: SettlementResult, winnerId: string): SettlementResult {
  const pots = result.pots.map((pot) => ({
    ...pot,
    winnerPlayerIds: [winnerId],
    awards: [{ playerId: winnerId, amount: pot.amount }],
  }));
  return {
    ...result,
    pots,
    awards: pots.map((pot) => ({ playerId: winnerId, amount: pot.amount })),
    totalAwarded: pots.reduce((sum, pot) => sum + pot.amount, 0),
  };
}
