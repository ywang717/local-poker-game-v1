import { expect, it } from 'vitest';
import { createDeck } from '../../src/game/cards';
import { applyAction, createTable, getLegalActions, startHand } from '../../src/game/gameEngine';
import type { GameState, PlayerAction } from '../../src/game/gameState';

function start(stacks: number[]) {
  return startHand(createTable({
    mode: 'STANDARD', tableSize: stacks.length === 2 ? 2 : 4, smallBlind: 5, bigBlind: 10, dealerSeat: 0,
    players: stacks.map((stack, seat) => ({ id: String(seat), seat, stack })),
  }), createDeck('STANDARD'));
}

function act(state: GameState, action: PlayerAction) {
  const result = applyAction(state, { playerId: String(state.actingSeat), action });
  if (!result.ok) throw Error(result.error.message);
  return result.state;
}

it('reopens only for seats facing a cumulative full increment and keeps the prior minimum', () => {
  let state = start([39, 200, 51, 200]);
  state = act(state, { kind: 'raise-to', amount: 30 });
  state = act(state, { kind: 'all-in' });
  state = act(state, { kind: 'call' });
  state = act(state, { kind: 'all-in' });
  expect.soft(getLegalActions(state, '3')).toContainEqual({ kind: 'raise-to', minAmount: 71, maxAmount: 200 });
  state = act(state, { kind: 'call' });
  expect(getLegalActions(state, '1').map(a => a.kind)).toEqual(['fold', 'call']);
});

it('does not give a deep SB a decision when the all-in BB cannot cover the SB', () => {
  const state = start([200, 4]);
  expect(state.street).toBe('SHOWDOWN');
  expect(state.communityCards).toHaveLength(5);
  expect(state.players[0].stack).toBe(195);
});

it('limits a heads-up blind call to the actual unmatched amount', () => {
  const state = start([200, 7]);
  expect(getLegalActions(state, '0')).toEqual([{ kind: 'fold' }, { kind: 'call', amount: 2 }]);
  expect(act(state, { kind: 'call' }).street).toBe('SHOWDOWN');
});

it('does not lower the minimum increment or reopen a check on a sub-blind flop jam', () => {
  let state = start([200, 200, 14, 200]);
  for (let i = 0; i < 3; i++) state = act(state, { kind: 'call' });
  state = act(state, { kind: 'check' });
  expect(state.street).toBe('FLOP');
  state = act(state, { kind: 'check' });
  state = act(state, { kind: 'all-in' });
  expect.soft(state.lastFullRaise).toBe(10);
  state = act(state, { kind: 'call' });
  state = act(state, { kind: 'call' });
  expect(getLegalActions(state, '1').map(a => a.kind)).toEqual(['fold', 'call']);
});
