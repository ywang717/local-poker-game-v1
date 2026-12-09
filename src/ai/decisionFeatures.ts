import type { Street } from '../game/gameState';

export type BettingIntent = 'VALUE' | 'SEMI_BLUFF' | 'BLUFF';

export function calculatePotOdds(toCall: number, potAmount: number): number {
  if (toCall <= 0) return 0;
  return toCall / Math.max(1, potAmount + toCall);
}

export function calculateSpr(effectiveStack: number, potAmount: number): number {
  if (potAmount <= 0) return Math.max(0, effectiveStack);
  return Math.max(0, effectiveStack) / potAmount;
}

export function selectBetFraction({
  street,
  strength,
  drawPotential,
  spr,
  intent,
  texture,
}: {
  street: Exclude<Street, 'PRE_FLOP' | 'SHOWDOWN' | 'SETTLEMENT'>;
  strength: number;
  drawPotential: number;
  spr: number;
  intent: BettingIntent;
  texture?: string;
}): 0.33 | 0.5 | 0.66 | 0.75 | 1 {
  if (intent === 'BLUFF') return street === 'RIVER' ? 0.33 : 0.5;
  if (intent === 'SEMI_BLUFF') return 0.5;
  if (spr <= 2.5) return 0.75;
  if (texture === 'WET' || texture === 'CONNECTED' || texture === 'MONOTONE') return 0.75;
  // Dry flop range bets stay small; strong value can still size up on later streets.
  if (street === 'FLOP' && texture === 'DRY' && strength < 0.85) return 0.33;
  if (street === 'RIVER' && strength >= 0.9 && drawPotential === 0) return 1;
  return street === 'RIVER' ? 0.75 : 0.66;
}

/** Minimum defense frequency: the share of the range that must continue vs a bet.
 * `potAmount` is the pot after the opponent's bet (the convention used by the
 * public AI context), so the pot before the bet is `potAmount - toCall`. */
export function calculateMdf(toCall: number, potAmount: number): number {
  if (toCall <= 0) return 1;
  const potBeforeBet = Math.max(0, potAmount - toCall);
  if (potBeforeBet <= 0) return 0;
  return Math.max(0, Math.min(1, potBeforeBet / potAmount));
}
