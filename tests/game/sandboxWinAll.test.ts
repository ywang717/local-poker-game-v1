import { describe, expect, it } from 'vitest';
import { createCard, createDeck } from '../../src/game/cards';
import { createTable, startHand } from '../../src/game/gameEngine';
import { advanceStreet, getLegalActions } from '../../src/game/betting';
import { settleGameState } from '../../src/game/handSettlement';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PokerTable } from '../../src/components/PokerTable/PokerTable';
import type { GameState } from '../../src/game/gameState';

function table() {
  return createTable({
    mode: 'STANDARD', tableSize: 2, smallBlind: 25, bigBlind: 50, dealerSeat: 0,
    players: [{ id: 'human', seat: 0, stack: 2_000, isHuman: true }, { id: 'ai', seat: 1, stack: 2_000 }],
  });
}

function showdownState(cheat: boolean): GameState {
  const started = startHand(table(), createDeck('STANDARD'), { sandboxWinAll: cheat });
  return {
    ...started,
    street: 'SHOWDOWN',
    actingSeat: null,
    communityCards: ['K♠', 'Q♥', 'J♣', '9♦', '7♥'].map((spec) => {
      const rank = spec[0] === 'A' ? 14 : spec[0] === 'K' ? 13 : spec[0] === 'Q' ? 12 : spec[0] === 'J' ? 11 : spec[0] === 'T' ? 10 : spec[0] === '9' ? 9 : 7;
      const suit = spec[1] === '♠' ? 'spades' : spec[1] === '♥' ? 'hearts' : spec[1] === '♣' ? 'clubs' : 'diamonds';
      return createCard(rank, suit as never);
    }),
    players: started.players.map((player) => player.isHuman
      ? { ...player, folded: false, allIn: true, holeCards: [createCard(2, 'clubs'), createCard(3, 'diamonds')], handContribution: 100, streetContribution: 100, stack: 1_900 }
      : { ...player, folded: false, allIn: true, holeCards: [createCard(14, 'spades'), createCard(14, 'hearts')], handContribution: 100, streetContribution: 100, stack: 1_900 }),
    pots: [], refunds: [],
  };
}

describe('sandbox win-all cheat', () => {
  it('does not change dealt cards when the cheat is enabled', () => {
    const normal = startHand(table(), createDeck('STANDARD'));
    const cheat = startHand(table(), createDeck('STANDARD'), { sandboxWinAll: true });
    const ids = (state: GameState) => state.players.map((player) => player.holeCards.map((card) => card.id));
    expect(ids(cheat)).toEqual(ids(normal));
    let normalBoard = normal;
    let cheatBoard = cheat;
    while (normalBoard.street !== 'SHOWDOWN' && normalBoard.street !== 'SETTLEMENT') normalBoard = advanceStreet(normalBoard);
    while (cheatBoard.street !== 'SHOWDOWN' && cheatBoard.street !== 'SETTLEMENT') cheatBoard = advanceStreet(cheatBoard);
    expect(cheatBoard.communityCards.map((card) => card.id)).toEqual(normalBoard.communityCards.map((card) => card.id));
  });

  it('removes fold only for the human while the cheat is active', () => {
    const started = startHand(table(), createDeck('STANDARD'), { sandboxWinAll: true });
    const human = started.players.find((player) => player.isHuman)!;
    const state = { ...started, actingSeat: human.seat, currentBet: 50, players: started.players.map((player) => player.id === human.id ? { ...player, hasActedStreet: false } : player) };
    const humanActions = getLegalActions(state, human.id);
    expect(humanActions.some((action) => action.kind === 'fold')).toBe(false);
    const ai = state.players.find((player) => player.id === 'ai')!;
    const aiState = { ...state, actingSeat: ai.seat, players: state.players.map((player) => player.id === ai.id ? { ...player, hasActedStreet: false } : player) };
    expect(getLegalActions(aiState, ai.id).some((action) => action.kind === 'fold')).toBe(true);
  });

  it('forces every pot to the human at settlement without changing card evaluation', () => {
    const state = showdownState(true);
    const settled = settleGameState(state);
    expect(settled.result.pots).toHaveLength(1);
    expect(settled.result.pots[0].winnerPlayerIds).toEqual(['human']);
    expect(settled.result.pots[0].awards).toEqual([{ playerId: 'human', amount: 200 }]);
    expect(settled.state.pots[0].winnerPlayerIds).toEqual(['human']);
    expect(settled.result.totalAwarded).toBe(200);
    expect(settled.state.players.find((player) => player.id === 'human')!.stack).toBe(2_100);
    expect(settled.evaluations.human.category).toBe('ONE_PAIR');
    expect(renderToStaticMarkup(createElement(PokerTable, { game: settled.state }))).toContain('一对');
  });

  it('keeps the real winner when the cheat is off', () => {
    const settled = settleGameState(showdownState(false));
    expect(settled.result.pots[0].winnerPlayerIds).toEqual(['ai']);
    expect(settled.result.pots[0].awards).toEqual([{ playerId: 'ai', amount: 200 }]);
  });
});
