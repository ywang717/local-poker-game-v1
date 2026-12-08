import type { PublicTableContext } from './publicContext';
import type { PlayerModel } from './playerModel';

export type OpponentStyle = 'UNKNOWN' | 'TIGHT' | 'LOOSE' | 'PASSIVE' | 'AGGRESSIVE' | 'CALLING_STATION' | 'BALANCED';

export type OpponentRead = {
  playerId: string;
  handsObserved: number;
  vpip: number;
  pfr: number;
  threeBet: number;
  foldToThreeBet: number;
  foldToBet: number;
  confidence: number;
  style: OpponentStyle;
};

/**
 * Shrinkage priors keep a player with two observed hands from being treated
 * like a known calling station. The prior is deliberately close to the
 * population baseline used by the pre/post-flop engines.
 */
const PRIOR = {
  vpip: 0.28,
  pfr: 0.2,
  threeBet: 0.08,
  foldToThreeBet: 0.6,
  foldToBet: 0.45,
} as const;
const PRIOR_WEIGHT = 20;

function clamp(value: number, low = 0, high = 1): number {
  return Math.max(low, Math.min(high, value));
}

function shrink(numerator: number, denominator: number, prior: number): number {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator)) return prior;
  return (Math.max(0, numerator) + prior * PRIOR_WEIGHT) / (Math.max(0, denominator) + PRIOR_WEIGHT);
}

function styleFor(vpip: number, pfr: number, confidence: number): OpponentStyle {
  if (confidence < 0.2) return 'UNKNOWN';
  if (vpip >= 0.38 && pfr <= 0.17) return 'CALLING_STATION';
  if (vpip <= 0.2) return 'TIGHT';
  if (pfr >= 0.28) return 'AGGRESSIVE';
  if (vpip >= 0.35) return 'LOOSE';
  if (pfr <= 0.14) return 'PASSIVE';
  return 'BALANCED';
}

function emptyRead(playerId: string): OpponentRead {
  return {
    playerId,
    handsObserved: 0,
    vpip: PRIOR.vpip,
    pfr: PRIOR.pfr,
    threeBet: PRIOR.threeBet,
    foldToThreeBet: PRIOR.foldToThreeBet,
    foldToBet: PRIOR.foldToBet,
    confidence: 0,
    style: 'UNKNOWN',
  };
}

/** Build a public-information-only read for one opponent. */
export function readOpponent(context: PublicTableContext, playerId: string): OpponentRead {
  const model: PlayerModel | undefined = context.opponentModels[playerId];
  if (!model) return emptyRead(playerId);
  const handsObserved = Math.max(0, model.handsObserved);
  const vpip = shrink(model.vpipHands, model.handsObserved, PRIOR.vpip);
  const pfr = shrink(model.pfrHands, model.handsObserved, PRIOR.pfr);
  const threeBet = shrink(model.threeBetCount, model.threeBetOpportunities, PRIOR.threeBet);
  const foldToThreeBet = shrink(model.foldToThreeBetCount, model.foldToThreeBetOpportunities, PRIOR.foldToThreeBet);
  const foldToBet = shrink(model.foldToBetCount, model.facedBetCount, PRIOR.foldToBet);
  const confidence = clamp(handsObserved / 60);
  return {
    playerId,
    handsObserved,
    // Rates are only used as bounded nudges; keep explicit rates for tests.
    vpip: clamp(vpip, 0.02, 0.9),
    pfr: clamp(pfr, 0, 0.8),
    threeBet: clamp(threeBet, 0, 0.5),
    foldToThreeBet: clamp(foldToThreeBet, 0.1, 0.95),
    foldToBet: clamp(foldToBet, 0.05, 0.95),
    confidence,
    style: styleFor(vpip, pfr, confidence),
  };
}

export function readOpponents(context: PublicTableContext): OpponentRead[] {
  return context.opponents.map((opponent) => readOpponent(context, opponent.id));
}

export function averageOpponentRead(context: PublicTableContext): OpponentRead {
  const reads = readOpponents(context).filter((read) => read.handsObserved > 0);
  if (reads.length === 0) return emptyRead('table');
  const average = (pick: (read: OpponentRead) => number) => reads.reduce((sum, read) => sum + pick(read), 0) / reads.length;
  const vpip = average((read) => read.vpip);
  const pfr = average((read) => read.pfr);
  const confidence = average((read) => read.confidence);
  return {
    playerId: 'table',
    handsObserved: Math.round(average((read) => read.handsObserved)),
    vpip,
    pfr,
    threeBet: average((read) => read.threeBet),
    foldToThreeBet: average((read) => read.foldToThreeBet),
    foldToBet: average((read) => read.foldToBet),
    confidence,
    style: styleFor(vpip, pfr, confidence),
  };
}

/** Bounded multiplier for bluff frequency against the current opponents. */
export function bluffFrequencyMultiplier(context: PublicTableContext): number {
  const reads = readOpponents(context).filter((read) => read.confidence >= 0.25);
  if (reads.length === 0) return 1;
  const averageFold = reads.reduce((sum, read) => sum + read.foldToBet, 0) / reads.length;
  const callingStations = reads.filter((read) => read.style === 'CALLING_STATION').length;
  // Calling stations suppress bluffs; high fold-to-bet opponents encourage them.
  return clamp(1 + (averageFold - 0.45) * 0.8 - callingStations * 0.12, 0.45, 1.35);
}
