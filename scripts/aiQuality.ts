/**
 * Reproducible AI quality benchmark.
 *
 * Usage:
 *   npm run benchmark:ai
 *   npm run benchmark:ai -- --hands 5000 --pairs 10000 --mode STANDARD
 *
 * This is intentionally not part of the default `npm test`: it is a tuning /
 * release-gate tool, not a unit test. Metrics use public observations only.
 */
import { chooseAction } from '../src/ai/aiEngine';
import { createExperienceReport, recordExperienceAction } from '../src/ai/experienceMetrics';
import { PERSONALITIES } from '../src/ai/personalities';
import { toPublicContext } from '../src/ai/publicContext';
import { createPlayerModel, recordObservedAction, type PlayerModel } from '../src/ai/playerModel';
import type { AIDifficulty } from '../src/ai/difficulty';
import type { GameMode } from '../src/game/rules';
import type { GameState, TableSize } from '../src/game/gameState';
import { createDeck, shuffleDeck } from '../src/game/cards';
import { nextDealerSeat } from '../src/game/dealer';
import { applyAction, createTable, startHand } from '../src/game/gameEngine';
import { settleGameState } from '../src/game/handSettlement';
import { runSimulation, seeded } from '../src/simulation/runSimulation';

const args = process.argv.slice(2);
function option(name: string, fallback: string): string {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] ?? fallback : fallback;
}
function positive(name: string, fallback: number): number {
  const value = Number(option(name, String(fallback)));
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`--${name} must be a positive integer`);
  return value;
}

const HANDS = positive('hands', 2_000);
const PAIRS = positive('pairs', 5_000);
const MODE = option('mode', 'BOTH').toUpperCase();
const MODES: GameMode[] = MODE === 'BOTH' ? ['STANDARD', 'SHORT_DECK'] : [MODE === 'SHORT_DECK' ? 'SHORT_DECK' : 'STANDARD'];

function rate(numerator: number, denominator: number): number {
  return denominator ? Math.round((numerator / denominator) * 1_000) / 10 : 0;
}

function metricsFor(mode: GameMode, difficulty: AIDifficulty): Record<string, unknown> {
  const report = createExperienceReport();
  const simulation = runSimulation({
    mode, tableSize: 6, hands: HANDS, difficulty,
    seed: 0x5100_0000 + difficulty + (mode === 'SHORT_DECK' ? 100 : 0),
    onAction: (context, action) => recordExperienceAction(report, {
      street: context.street, toCall: context.toCall, potAmount: context.potAmount,
      handId: context.handId, aiPlayerId: context.aiPlayerId, bigBlind: context.bigBlind,
      currentBet: context.currentBet, lastFullRaise: context.lastFullRaise,
      actionHistory: context.actionHistory, players: context.players, self: context.self,
    }, action),
  });
  const m = report.metrics;
  return {
    mode, difficulty, hands: simulation.handsCompleted,
    vpip: rate(m.vpip.numerator, m.vpip.denominator),
    pfr: rate(m.pfr.numerator, m.pfr.denominator),
    threeBet: rate(m.threeBet.numerator, m.threeBet.denominator),
    foldToThreeBet: rate(m.foldToThreeBet.numerator, m.foldToThreeBet.denominator),
    cBet: rate(m.cBet.numerator, m.cBet.denominator),
    allIn: rate(m.activeAllIn.numerator, m.activeAllIn.denominator),
    preflopAllIn: rate(m.preflopAllIn.numerator, m.preflopAllIn.denominator),
    postflopAllIn: rate(m.postflopAllIn.numerator, m.postflopAllIn.denominator),
    averagePot: Math.round(m.pot.numerator / Math.max(1, m.pot.denominator)),
    safety: {
      illegalActions: simulation.illegalActions, deadlocks: simulation.deadlocks,
      negativeChipStates: simulation.negativeChipStates, unclaimedPots: simulation.unclaimedPots,
      chipConservationFailures: simulation.chipConservationFailures,
    },
  };
}

function updateModels(models: Record<string, PlayerModel>, state: GameState): void {
  const pot = state.pots.reduce((sum, entry) => sum + entry.amount, 0);
  for (const action of state.actionHistory) {
    const model = models[action.playerId] ?? createPlayerModel();
    models[action.playerId] = recordObservedAction(model, { ...action, handId: state.handId, potAmount: pot });
  }
}

function playHand(mode: GameMode, deck: ReturnType<typeof createDeck>, hand: number, dealer: number, levelForSeat: (seat: number) => AIDifficulty, models: Record<string, PlayerModel>, decisionRng: () => number, suffix: string): { state: GameState; levels: Map<number, AIDifficulty>; netBySeat: Map<number, number> } {
  const tableSize: TableSize = 6;
  const table = createTable({
    mode, tableSize, smallBlind: 5, bigBlind: 10, dealerSeat: dealer,
    players: Array.from({ length: tableSize }, (_, seat) => ({ id: `p${seat}`, name: `P${seat}`, seat, stack: 1_000, isHuman: seat === 0, personalityId: 'BALANCED' as const })),
  });
  table.handNumber = hand;
  let state = startHand(table, [...deck]);
  state.handId = `quality-${hand}-${suffix}`;
  let guard = 0;
  while (state.street !== 'SHOWDOWN' && state.street !== 'SETTLEMENT') {
    if (state.actingSeat === null || guard++ > 500) throw new Error(`AI benchmark deadlock at hand ${hand}`);
    const actor = state.players.find((player) => player.seat === state.actingSeat);
    if (!actor) throw new Error(`Missing actor at hand ${hand}`);
    const context = toPublicContext(state, actor.id, models);
    const action = chooseAction(context, levelForSeat(actor.seat), PERSONALITIES.BALANCED, decisionRng);
    const transition = applyAction(state, { playerId: actor.id, action });
    if (!transition.ok) throw new Error(`Illegal AI action at hand ${hand}: ${transition.error.message}`);
    state = transition.state;
  }
  const settled = settleGameState(state).state;
  updateModels(models, state);
  const levels = new Map(settled.players.map((player) => [player.seat, levelForSeat(player.seat)]));
  const netBySeat = new Map(settled.players.map((player) => [player.seat, player.stack - 1_000]));
  return { state: settled, levels, netBySeat };
}

function crossPlay(): Record<string, unknown> {
  const mode: GameMode = 'STANDARD';
  const dealRng = seeded(0x2026_1208);
  const models: Record<string, PlayerModel> = {};
  const net: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const hands: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let dealer = 0;
  for (let pair = 0; pair < PAIRS; pair += 1) {
    const deck = shuffleDeck(createDeck(mode), dealRng);
    const copies: Array<(seat: number) => AIDifficulty> = [
      (seat) => (seat < 3 ? 5 : 1),
      (seat) => (seat < 3 ? 1 : 5),
    ];
    for (const [copy, levelForSeat] of copies.entries()) {
      const result = playHand(mode, deck, pair, dealer, levelForSeat, models, seeded(0x7000_0000 + pair * 2 + copy), `pair-${copy}`);
      for (const [seat, level] of result.levels) {
        net[level] += result.netBySeat.get(seat) ?? 0;
        hands[level] += 1;
      }
    }
    dealer = nextDealerSeat(6, dealer, new Set(Array.from({ length: 6 }, (_, seat) => seat)));
  }
  return {
    mode, pairs: PAIRS, handsPerLevel: hands[5],
    lv5Net: net[5], lv1Net: net[1],
    lv5BBper100: Math.round((net[5] / Math.max(1, hands[5]) / 10) * 10_000) / 100,
    lv1BBper100: Math.round((net[1] / Math.max(1, hands[1]) / 10) * 10_000) / 100,
  };
}

const metrics = MODES.flatMap((mode) => ([1, 3, 5] as const).map((difficulty) => metricsFor(mode, difficulty)));
const report = {
  generatedAt: new Date().toISOString(),
  config: { hands: HANDS, pairs: PAIRS, modes: MODES },
  metrics,
  crossPlay: crossPlay(),
};
console.log(JSON.stringify(report, null, 2));
