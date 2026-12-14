import { describe, expect, it } from 'vitest';
import { createCard, createDeck } from '../../src/game/cards';
import { createTable, startHand } from '../../src/game/gameEngine';
import { advanceStreet, getLegalActions } from '../../src/game/betting';
import { settleGameState } from '../../src/game/handSettlement';
import { compareEvaluations, evaluateHand } from '../../src/game/handEvaluator';
import { rigUnrevealedBoard } from '../../src/game/sandboxCheat';
import type { GameState } from '../../src/game/gameState';

function table() {
  return createTable({
    mode: 'STANDARD', tableSize: 2, smallBlind: 25, bigBlind: 50, dealerSeat: 0,
    players: [{ id: 'human', seat: 0, stack: 2_000, isHuman: true }, { id: 'ai', seat: 1, stack: 2_000 }],
  });
}

function start(cheat: boolean) {
  return startHand(table(), createDeck('STANDARD'), { sandboxWinAll: cheat });
}

function toRiver(state: GameState): GameState {
  let next = state;
  while (next.street !== 'SHOWDOWN' && next.street !== 'SETTLEMENT') next = advanceStreet(next);
  return next;
}

function showdownState(cheat: boolean): GameState {
  const started = start(cheat);
  return {
    ...started,
    street: 'SHOWDOWN',
    actingSeat: null,
    communityCards: ['K♠', 'Q♥', 'J♣', '9♦', '7♥'].map((spec) => {
      const rank = spec[0] === 'K' ? 13 : spec[0] === 'Q' ? 12 : spec[0] === 'J' ? 11 : spec[0] === '9' ? 9 : 7;
      const suit = spec[1] === '♠' ? 'spades' : spec[1] === '♥' ? 'hearts' : spec[1] === '♣' ? 'clubs' : 'diamonds';
      return createCard(rank, suit as never);
    }),
    players: started.players.map((player) => player.isHuman
      ? { ...player, folded: false, allIn: true, holeCards: [createCard(2, 'clubs'), createCard(3, 'diamonds')], handContribution: 100, streetContribution: 100, stack: 1_900 }
      : { ...player, folded: false, allIn: true, holeCards: [createCard(14, 'spades'), createCard(14, 'hearts')], handContribution: 100, streetContribution: 100, stack: 1_900 }),
    pots: [], refunds: [],
  };
}

describe('sandbox pre-dealt board cheat', () => {
  it('keeps every hole card unchanged while arranging only future board cards', () => {
    const normal = start(false);
    const cheat = start(true);
    const holes = (state: GameState) => state.players.map((player) => player.holeCards.map((card) => card.id));
    expect(holes(cheat)).toEqual(holes(normal));
    const normalRiver = toRiver(normal);
    const cheatRiver = toRiver(cheat);
    // Board cards are deliberately different; the human still has the same hole cards.
    expect(holes(cheatRiver)).toEqual(holes(normalRiver));
    expect(cheatRiver.communityCards.map((card) => card.id)).not.toEqual(normalRiver.communityCards.map((card) => card.id));
  });

  it('turns a royal-flush hole card into the unique nuts without touching holes', () => {
    const started = start(true);
    const human = started.players.find((player) => player.isHuman)!;
    const arranged: GameState = {
      ...started,
      sandboxWinAll: true,
      players: started.players.map((player) => player.id === 'human'
        ? { ...player, holeCards: [createCard(14, 'spades'), createCard(2, 'diamonds')] }
        : { ...player, holeCards: [createCard(3, 'clubs'), createCard(4, 'hearts')] }),
    };
    // Re-run the board rigger now that the test controls the hole cards.
    rigUnrevealedBoard(arranged);
    const river = toRiver(arranged);
    const humanResult = evaluateHand(river.players.find((player) => player.id === 'human')!.holeCards, river.communityCards, 'STANDARD');
    const aiResult = evaluateHand(river.players.find((player) => player.id === 'ai')!.holeCards, river.communityCards, 'STANDARD');
    expect(humanResult.category).toBe('ROYAL_FLUSH');
    expect(compareEvaluations(humanResult, aiResult, 'STANDARD')).toBeGreaterThan(0);
    expect(river.players.find((player) => player.id === 'human')!.holeCards.map((card) => card.id)).toEqual([createCard(14, 'spades').id, createCard(2, 'diamonds').id]);
    expect(river.players.find((player) => player.id === 'ai')!.holeCards.map((card) => card.id)).toEqual([createCard(3, 'clubs').id, createCard(4, 'hearts').id]);
  });

  it('does not change the flop once it has been revealed', () => {
    const started = start(true);
    let flop = started;
    while (flop.street !== 'FLOP') flop = advanceStreet(flop);
    const revealed = flop.communityCards.map((card) => card.id);
    const river = toRiver(flop);
    expect(river.communityCards.slice(0, 3).map((card) => card.id)).toEqual(revealed);
  });

  it('does not force a pot when the pre-dealt board was replaced by a losing board', () => {
    const state = showdownState(true);
    const settled = settleGameState(state);
    expect(settled.result.pots[0].winnerPlayerIds).toEqual(['ai']);
    expect(settled.result.pots[0].awards).toEqual([{ playerId: 'ai', amount: 200 }]);
    expect(settled.state.players.find((player) => player.id === 'human')!.stack).toBe(1_900);
  });

  it('keeps fold disabled for the human but not for the AI', () => {
    const started = start(true);
    const human = started.players.find((player) => player.isHuman)!;
    const state = { ...started, actingSeat: human.seat, currentBet: 50, players: started.players.map((player) => player.id === human.id ? { ...player, hasActedStreet: false } : player) };
    expect(getLegalActions(state, human.id).some((action) => action.kind === 'fold')).toBe(false);
    const ai = state.players.find((player) => player.id === 'ai')!;
    const aiState = { ...state, actingSeat: ai.seat, players: state.players.map((player) => player.id === ai.id ? { ...player, hasActedStreet: false } : player) };
    expect(getLegalActions(aiState, ai.id).some((action) => action.kind === 'fold')).toBe(true);
  });

  it('leaves the board untouched when the cheat is off', () => {
    const state = showdownState(false);
    const settled = settleGameState(state);
    expect(settled.result.pots[0].winnerPlayerIds).toEqual(['ai']);
  });
});
