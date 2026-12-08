import type { ActionRecord } from '../game/gameState';
import type { HandSummary } from '../career/handHistory';

export type ObservedActionRecord = ActionRecord & {
  handId?: string;
  facingBet?: boolean;
  isThreeBet?: boolean;
  potAmount?: number;
  facingOpen?: boolean;
  facingThreeBet?: boolean;
  isFourBet?: boolean;
  foldToThreeBet?: boolean;
  raiseSize?: number;
  voluntary?: boolean;
  isPfr?: boolean;
};

export type PlayerModel = {
  handsObserved: number;
  vpipHands: number;
  pfrHands: number;
  threeBetCount: number;
  threeBetOpportunities: number;
  fourBetCount: number;
  fourBetOpportunities: number;
  foldToThreeBetCount: number;
  foldToThreeBetOpportunities: number;
  raiseSizingSamples: number;
  raiseSizingSum: number;
  facedBetCount: number;
  foldToBetCount: number;
  totalActions: number;
  averageBetFraction: number;
  recentActions: ObservedActionRecord[];
  seenHands: string[];
  vpipSeenHands: string[];
  pfrSeenHands: string[];
};

/** Retain only the tail of a player's action stream to bound model memory. */
const RECENT_ACTION_LIMIT = 50;

/** Set-based hand dedupe used while replaying the full saved history. */
type SeenHandsTracker = {
  seenHands: Set<string>;
  vpipSeenHands: Set<string>;
  pfrSeenHands: Set<string>;
};

export function createPlayerModel(): PlayerModel {
  return {
    handsObserved: 0,
    vpipHands: 0,
    pfrHands: 0,
    threeBetCount: 0,
    threeBetOpportunities: 0,
    fourBetCount: 0,
    fourBetOpportunities: 0,
    foldToThreeBetCount: 0,
    foldToThreeBetOpportunities: 0,
    raiseSizingSamples: 0,
    raiseSizingSum: 0,
    facedBetCount: 0,
    foldToBetCount: 0,
    totalActions: 0,
    averageBetFraction: 0,
    recentActions: [],
    seenHands: [],
    vpipSeenHands: [],
    pfrSeenHands: [],
  };
}

function trackerFor(model: PlayerModel): SeenHandsTracker {
  return {
    seenHands: new Set(model.seenHands),
    vpipSeenHands: new Set(model.vpipSeenHands),
    pfrSeenHands: new Set(model.pfrSeenHands),
  };
}

function isAggressiveAction(record: Pick<ActionRecord, 'action' | 'isAggressiveRaise' | 'isAllInCall'>): boolean {
  return record.isAggressiveRaise
    ?? (record.action === 'bet-to' || record.action === 'raise-to' || record.action === 'all-in' && !record.isAllInCall);
}

/**
 * Apply one observation in place. The mutable path is reserved for history
 * replay, where `tracker` keeps per-hand dedupe at O(1) instead of scanning
 * ever-growing arrays for every action of every hand.
 */
function applyObservedAction(next: PlayerModel, record: ObservedActionRecord, tracker?: SeenHandsTracker): void {
  next.recentActions.push({ ...record });
  if (next.recentActions.length > RECENT_ACTION_LIMIT) {
    next.recentActions.splice(0, next.recentActions.length - RECENT_ACTION_LIMIT);
  }
  if (record.handId) {
    const alreadySeen = tracker ? tracker.seenHands.has(record.handId) : next.seenHands.includes(record.handId);
    if (!alreadySeen) {
      tracker?.seenHands.add(record.handId);
      next.seenHands.push(record.handId);
      next.handsObserved += 1;
    }
  }
  next.totalActions += 1;
  const voluntary = record.voluntary ?? (record.action === 'call' || record.action === 'bet-to' || record.action === 'raise-to' || record.action === 'all-in');
  if (voluntary && record.handId) {
    const alreadySeen = tracker ? tracker.vpipSeenHands.has(record.handId) : next.vpipSeenHands.includes(record.handId);
    if (!alreadySeen) {
      tracker?.vpipSeenHands.add(record.handId);
      next.vpipSeenHands.push(record.handId);
      next.vpipHands += 1;
    }
  }
  const raised = isAggressiveAction(record);
  if ((record.isPfr ?? raised) && record.street === 'PRE_FLOP' && record.handId) {
    const alreadySeen = tracker ? tracker.pfrSeenHands.has(record.handId) : next.pfrSeenHands.includes(record.handId);
    if (!alreadySeen) {
      tracker?.pfrSeenHands.add(record.handId);
      next.pfrSeenHands.push(record.handId);
      next.pfrHands += 1;
    }
  }
  if (record.facingBet) {
    next.facedBetCount += 1;
    if (record.action === 'fold') next.foldToBetCount += 1;
  }
  if (record.isThreeBet) next.threeBetCount += 1;
  if (record.facingOpen && record.street === 'PRE_FLOP') next.threeBetOpportunities += 1;
  if (record.facingThreeBet && record.street === 'PRE_FLOP') next.fourBetOpportunities += 1;
  if (record.isFourBet) next.fourBetCount += 1;
  if (record.facingThreeBet && record.street === 'PRE_FLOP') {
    next.foldToThreeBetOpportunities += 1;
    if (record.foldToThreeBet || record.action === 'fold') next.foldToThreeBetCount += 1;
  }
  if ((record.raiseSize ?? 0) > 0) {
    next.raiseSizingSamples += 1;
    next.raiseSizingSum += record.raiseSize!;
  } else if (raised && record.potAmount && record.potAmount > 0) {
    next.raiseSizingSamples += 1;
    next.raiseSizingSum += record.amount / record.potAmount;
  }
  if (record.potAmount && record.potAmount > 0 && raised) {
    const fraction = record.amount / record.potAmount;
    const previous = next.totalActions - 1;
    next.averageBetFraction = previous > 0 ? (next.averageBetFraction * previous + fraction) / next.totalActions : fraction;
  }
}

export function recordObservedAction(model: PlayerModel, record: ObservedActionRecord): PlayerModel {
  const next: PlayerModel = {
    ...model,
    recentActions: [...model.recentActions],
    seenHands: [...model.seenHands],
    vpipSeenHands: [...model.vpipSeenHands],
    pfrSeenHands: [...model.pfrSeenHands],
  };
  applyObservedAction(next, record);
  return next;
}

export function modelRates(model: PlayerModel): { vpip: number; pfr: number; threeBet: number; fourBet: number; foldToBet: number; foldToThreeBet: number; averageRaiseSize: number } {
  return {
    vpip: model.handsObserved ? model.vpipHands / model.handsObserved : 0,
    pfr: model.handsObserved ? model.pfrHands / model.handsObserved : 0,
    threeBet: model.threeBetOpportunities ? model.threeBetCount / model.threeBetOpportunities : 0,
    fourBet: model.fourBetOpportunities ? model.fourBetCount / model.fourBetOpportunities : 0,
    foldToBet: model.facedBetCount ? model.foldToBetCount / model.facedBetCount : 0,
    foldToThreeBet: model.foldToThreeBetOpportunities ? model.foldToThreeBetCount / model.foldToThreeBetOpportunities : 0,
    averageRaiseSize: model.raiseSizingSamples ? model.raiseSizingSum / model.raiseSizingSamples : 0,
  };
}

/**
 * Build public-action tendencies from saved hand history without reading any
 * hole cards. History is stored newest-first; replaying it oldest-first keeps
 * `recentActions` chronological while counts stay order-independent.
 *
 * The previous implementation rescanned and copied every seen-hand array for
 * each action, which made a 10,000-hand career take multiple seconds to
 * rebuild on every settlement. This pass is O(hands + actions).
 */
export function buildPlayerModels(history: readonly HandSummary[]): Readonly<Record<string, PlayerModel>> {
  const models: Record<string, PlayerModel> = {};
  const trackers: Record<string, SeenHandsTracker> = {};
  for (let handIndex = history.length - 1; handIndex >= 0; handIndex -= 1) {
    const hand = history[handIndex];
    const aggressivePlayersByStreet = new Map<string, Set<string>>();
    for (const action of hand.actionHistory) {
      let model = models[action.playerId];
      if (!model) {
        model = createPlayerModel();
        models[action.playerId] = model;
        trackers[action.playerId] = trackerFor(model);
      }
      const aggressors = aggressivePlayersByStreet.get(action.street);
      const priorStreetAggression = Boolean(aggressors
        && aggressors.size > (aggressors.has(action.playerId) ? 1 : 0));
      applyObservedAction(model, {
        ...action,
        handId: hand.handId,
        // Legacy pre-flop fold records often contain no preceding public
        // action, so retain their explicit opportunity for compatibility.
        // Post-flop opportunities require an actual prior aggressive action.
        facingBet: action.facingBet ?? (action.street === 'PRE_FLOP' ? action.action === 'fold' || priorStreetAggression : priorStreetAggression),
        // A saved action does not contain enough public history to prove that
        // a raise was a 3-Bet. Only explicit observations may set the flag.
        potAmount: hand.finalPot,
      }, trackers[action.playerId]);
      if (isAggressiveAction(action)) {
        if (aggressors) aggressors.add(action.playerId);
        else aggressivePlayersByStreet.set(action.street, new Set([action.playerId]));
      }
    }
  }
  return models;
}
