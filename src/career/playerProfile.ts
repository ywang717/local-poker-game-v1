import type { CareerState } from './careerState';
import type { MatchType } from '../match/matchTypes';
import type { GameMode } from '../game/rules';
import type { HandSummary } from './handHistory';
import type { HandStatsFact, PositionGroup } from './handStats';
import { aggregateHandStats, startingHandClasses } from './handStats';

export type PlayerStyleId =
  | 'TIGHT_PASSIVE'
  | 'TIGHT_AGGRESSIVE'
  | 'LOOSE_PASSIVE'
  | 'LOOSE_AGGRESSIVE'
  | 'BALANCED'
  | 'UNKNOWN';

export type PlayerProfileMetrics = {
  vpip: number | null;
  pfr: number | null;
  af: number | null;
  threeBet: number | null;
  foldToThreeBet: number | null;
  foldToPostflopBet: number | null;
  wtsd: number | null;
  wsd: number | null;
};

export type PositionLeak = {
  position: PositionGroup;
  labelZh: string;
  hands: number;
  bb100: number;
};

export type StartingHandLeak = {
  startingHand: string;
  hands: number;
  bb100: number;
};

export type PlayerProfile = {
  style: PlayerStyleId;
  labelZh: string;
  labelEn: string;
  confidence: number;
  sampleHands: number;
  metrics: PlayerProfileMetrics;
  positionLeaks: PositionLeak[];
  startingHandLeaks: StartingHandLeak[];
  mode: GameMode;
  matchType: MatchType;
  tableSize: number;
  tableLevel: number;
};

export type ProfileBaseline = {
  vpip: number;
  tightVpip: number;
  looseVpip: number;
  passiveAf: number;
  aggressiveAf: number;
  passivePfrRatio: number;
  aggressivePfrRatio: number;
};

const LABELS: Record<PlayerStyleId, { zh: string; en: string }> = {
  TIGHT_PASSIVE: { zh: '紧弱', en: 'TP' },
  TIGHT_AGGRESSIVE: { zh: '紧凶', en: 'TAG' },
  LOOSE_PASSIVE: { zh: '松弱', en: 'LP' },
  LOOSE_AGGRESSIVE: { zh: '松凶', en: 'LAG' },
  BALANCED: { zh: '均衡', en: 'BAL' },
  UNKNOWN: { zh: '样本不足', en: 'UNKNOWN' },
};

const POSITION_LABELS: Record<PositionGroup, string> = {
  EARLY: '前位',
  MIDDLE: '中位',
  LATE: '后位',
  SB: '小盲',
  BB: '大盲',
  HEADS_UP: '单挑',
};

export function profileBaseline(mode: GameMode, tableSize = 6, matchType: MatchType = 'CASH', tableLevel = 1): ProfileBaseline {
  // 6-max cash is the reference. Full rings play tighter, short-handed rings
  // wider, tournaments tighter, and higher live levels slightly tighter.
  const base = mode === 'SHORT_DECK'
    ? { vpip: 0.38, tightVpip: 0.32, looseVpip: 0.42, passiveAf: 1.2, aggressiveAf: 2.0, passivePfrRatio: 0.55, aggressivePfrRatio: 0.72 }
    : { vpip: 0.28, tightVpip: 0.24, looseVpip: 0.32, passiveAf: 1.3, aggressiveAf: 2.0, passivePfrRatio: 0.55, aggressivePfrRatio: 0.72 };
  const sizeShift = tableSize <= 3 ? 0.06 : tableSize <= 5 ? 0.03 : tableSize >= 8 ? -0.03 : 0;
  const typeShift = matchType === 'MINI_TOURNAMENT' ? -0.02 : 0;
  const levelShift = tableLevel >= 4 ? -0.01 : 0;
  const shift = sizeShift + typeShift + levelShift;
  return {
    ...base,
    vpip: Math.max(0.16, base.vpip + shift),
    tightVpip: Math.max(0.14, base.tightVpip + shift),
    looseVpip: Math.max(0.2, base.looseVpip + shift),
  };
}

function ratio(numerator: number, denominator: number): number | null {
  return denominator > 0 ? numerator / denominator : null;
}

function factsFor(career: CareerState, matchType: MatchType, mode: GameMode): HandStatsFact[] {
  return (career.handStats ?? []).filter((fact) => fact.matchType === matchType && fact.mode === mode);
}

function historyFor(career: CareerState, matchType: MatchType, mode: GameMode): HandSummary[] {
  return career.handHistory.filter((hand) => (hand.matchType ?? 'CASH') === matchType && hand.mode === mode);
}

function humanAction(hand: HandSummary, playerId: string): boolean {
  return playerId === (hand.playerId ?? 'human');
}

function aggressionFromHistory(history: readonly HandSummary[]): { af: number | null; foldToBet: number | null } {
  let aggressive = 0;
  let calls = 0;
  let facedBet = 0;
  let folded = 0;
  for (const hand of history) {
    for (const action of hand.actionHistory) {
      if (!humanAction(hand, action.playerId) || action.street === 'PRE_FLOP') continue;
      if (action.action === 'bet-to' || action.action === 'raise-to' || action.action === 'all-in' && !action.isAllInCall) aggressive += 1;
      else if (action.action === 'call') calls += 1;
      if (action.facingBet) {
        facedBet += 1;
        if (action.action === 'fold') folded += 1;
      }
    }
  }
  const af = aggressive + calls >= 10 ? aggressive / Math.max(1, calls) : null;
  const foldToBet = facedBet >= 10 ? folded / facedBet : null;
  return { af, foldToBet };
}

function foldToThreeBetFromHistory(history: readonly HandSummary[]): number | null {
  let opportunities = 0;
  let folds = 0;
  for (const hand of history) {
    const playerId = hand.playerId ?? 'human';
    let humanRaised = 0;
    let preflopRaises = 0;
    let facedThreeBet = false;
    for (const action of hand.actionHistory) {
      if (action.street !== 'PRE_FLOP') continue;
      const aggressive = action.action === 'raise-to' || action.action === 'bet-to' || (action.action === 'all-in' && !action.isAllInCall);
      if (action.playerId === playerId) {
        if (facedThreeBet) {
          opportunities += 1;
          if (action.action === 'fold') folds += 1;
          facedThreeBet = false;
        }
        if (aggressive) {
          humanRaised += 1;
          preflopRaises += 1;
        }
      } else if (aggressive) {
        // Only the second pre-flop raise (an opponent's 3-Bet over our open)
        // counts.  A 4-Bet after our own 3-Bet is not a Fold-to-3-Bet spot.
        if (humanRaised === 1 && preflopRaises === 1) facedThreeBet = true;
        else if (facedThreeBet) facedThreeBet = false;
        preflopRaises += 1;
      }
    }
  }
  return opportunities >= 10 ? folds / opportunities : null;
}

function positionLeaksFromFacts(facts: readonly HandStatsFact[]): PositionLeak[] {
  const groups = new Map<PositionGroup, { hands: number; profitBB: number }>();
  for (const fact of facts) {
    if (!fact.positionGroup) continue;
    const current = groups.get(fact.positionGroup) ?? { hands: 0, profitBB: 0 };
    current.hands += 1;
    current.profitBB += fact.playerNetBB;
    groups.set(fact.positionGroup, current);
  }
  return [...groups.entries()]
    .filter(([, entry]) => entry.hands >= 20 && entry.profitBB < 0)
    .map(([position, entry]) => ({ position, labelZh: POSITION_LABELS[position], hands: entry.hands, bb100: entry.profitBB / entry.hands * 100 }))
    .sort((left, right) => left.bb100 - right.bb100)
    .slice(0, 3);
}

function startingHandLeaksFromFacts(facts: readonly HandStatsFact[], mode: GameMode): StartingHandLeak[] {
  if (facts.length === 0) return [];
  const valid = new Set(startingHandClasses(mode));
  return aggregateHandStats(facts.filter((fact) => valid.has(fact.startingHand)), startingHandClasses(mode))
    .filter((row) => row.hands >= 20 && row.totalProfitBB < 0)
    .map((row) => ({ startingHand: row.startingHand, hands: row.hands, bb100: row.totalProfitBB / row.hands * 100 }))
    .sort((left, right) => left.bb100 - right.bb100)
    .slice(0, 3);
}

function styleFor(profile: {
  vpip: number | null;
  pfr: number | null;
  af: number | null;
  sampleHands: number;
  mode: GameMode;
  tableSize: number;
  matchType: MatchType;
  tableLevel: number;
}): PlayerStyleId {
  if (profile.sampleHands < 50 || profile.vpip === null || profile.pfr === null) return 'UNKNOWN';
  const baseline = profileBaseline(profile.mode, profile.tableSize, profile.matchType, profile.tableLevel);
  const pfrRatio = profile.pfr / Math.max(0.01, profile.vpip);
  const passive = (profile.af !== null && profile.af < baseline.passiveAf) || pfrRatio < baseline.passivePfrRatio;
  const aggressive = (profile.af !== null && profile.af >= baseline.aggressiveAf) || pfrRatio >= baseline.aggressivePfrRatio;
  if (profile.vpip < baseline.tightVpip) return aggressive ? 'TIGHT_AGGRESSIVE' : 'TIGHT_PASSIVE';
  if (profile.vpip > baseline.looseVpip) return aggressive ? 'LOOSE_AGGRESSIVE' : 'LOOSE_PASSIVE';
  if (passive && profile.vpip > baseline.vpip) return 'LOOSE_PASSIVE';
  return 'BALANCED';
}

export function buildPlayerProfile(career: CareerState, matchType: MatchType, mode: GameMode): PlayerProfile {
  const facts = factsFor(career, matchType, mode);
  const history = historyFor(career, matchType, mode);
  const sampleHands = facts.length > 0 ? facts.reduce((sum, fact) => sum + fact.hands, 0) : history.length;
  const tableCounts = new Map<number, number>();
  const levelCounts = new Map<number, number>();
  for (const fact of facts) {
    tableCounts.set(fact.tableSize, (tableCounts.get(fact.tableSize) ?? 0) + fact.hands);
    levelCounts.set(fact.tableLevel, (levelCounts.get(fact.tableLevel) ?? 0) + fact.hands);
  }
  const tableSize = [...tableCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? career.defaultTableSize ?? 6;
  const tableLevel = [...levelCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 1;
  const vpipNumerator = facts.reduce((sum, fact) => sum + fact.vpip, 0);
  const vpipDenominator = facts.reduce((sum, fact) => sum + (fact.vpipKnown === false ? 0 : fact.hands), 0);
  const pfrNumerator = facts.reduce((sum, fact) => sum + fact.pfr, 0);
  const pfrDenominator = facts.reduce((sum, fact) => sum + (fact.pfrKnown === false ? 0 : fact.hands), 0);
  const legacyVpip = history.filter((hand) => hand.vpip === true).length;
  const legacyVpipKnown = history.filter((hand) => hand.vpip !== undefined).length;
  const legacyPfr = history.filter((hand) => hand.pfr === true).length;
  const legacyPfrKnown = history.filter((hand) => hand.pfr !== undefined).length;
  const vpip = ratio(vpipDenominator > 0 ? vpipNumerator : legacyVpip, vpipDenominator > 0 ? vpipDenominator : legacyVpipKnown);
  const pfr = ratio(pfrDenominator > 0 ? pfrNumerator : legacyPfr, pfrDenominator > 0 ? pfrDenominator : legacyPfrKnown);
  const threeBetNumerator = facts.reduce((sum, fact) => sum + fact.threeBet, 0);
  const threeBetDenominator = facts.reduce((sum, fact) => sum + (fact.threeBetKnown === false ? 0 : fact.threeBetOpportunity), 0);
  const foldToThreeBet = foldToThreeBetFromHistory(history);
  const showdownHands = facts.reduce((sum, fact) => sum + fact.showdown, 0);
  const sawFlopHands = facts.reduce((sum, fact) => sum + fact.sawFlop, 0);
  const showdownWon = facts.reduce((sum, fact) => sum + fact.showdownWon, 0);
  const actionRates = aggressionFromHistory(history);
  const metrics: PlayerProfileMetrics = {
    vpip,
    pfr,
    af: actionRates.af,
    threeBet: ratio(threeBetNumerator, threeBetDenominator),
    foldToThreeBet,
    foldToPostflopBet: actionRates.foldToBet,
    wtsd: ratio(showdownHands, sawFlopHands),
    wsd: ratio(showdownWon, showdownHands),
  };
  const style = styleFor({ vpip, pfr, af: actionRates.af, sampleHands, mode, tableSize, matchType, tableLevel });
  const labels = LABELS[style];
  return {
    style,
    labelZh: labels.zh,
    labelEn: labels.en,
    confidence: Math.max(0, Math.min(1, sampleHands / 300)),
    sampleHands,
    metrics,
    positionLeaks: positionLeaksFromFacts(facts),
    startingHandLeaks: startingHandLeaksFromFacts(facts, mode),
    mode,
    matchType,
    tableSize,
    tableLevel,
  };
}
