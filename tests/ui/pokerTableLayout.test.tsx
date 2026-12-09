import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createCard, createDeck } from '../../src/game/cards';
import { createTable, startHand } from '../../src/game/gameEngine';
import type { GameState, TableSize } from '../../src/game/gameState';
import { PokerTable } from '../../src/components/PokerTable/PokerTable';
import { positionLabelForSeat, seatLayout } from '../../src/components/PokerTable/seatLayout';

const NAMES = ['玩家', '托尼', '凯文', '迈克', '安迪', '杰克', '汤姆', '丹尼', '保罗'];

function tableGame(size: TableSize): GameState {
  const table = createTable({
    mode: 'STANDARD',
    tableSize: size,
    smallBlind: 5,
    bigBlind: 10,
    dealerSeat: 0,
    players: Array.from({ length: size }, (_, seat) => ({
      id: seat === 0 ? 'human' : `ai-${seat}`,
      name: NAMES[seat],
      seat,
      isHuman: seat === 0,
      stack: 10_000,
    })),
  });
  return startHand(table, createDeck('STANDARD'));
}

function renderedPoints(html: string): string[] {
  return [...html.matchAll(/--seat-x:([\d.]+)%;--seat-y:([\d.]+)%/g)].map((match) => `${match[1]},${match[2]}`);
}

describe('seat ring layout', () => {
  it('rotates the human to index 0 at the bottom centre of the ring', () => {
    for (const size of [2, 6, 9] as const) {
      const game = tableGame(size);
      const layout = seatLayout(game.players);
      expect(layout).toHaveLength(size);
      expect(layout[0].player.isHuman).toBe(true);
      expect(layout[0].index).toBe(0);
      expect(layout[0].x).toBeCloseTo(50, 5);
      expect(layout[0].y).toBeCloseTo(85, 5);
    }
  });

  it('keeps the human first even when the engine seat order starts with an AI', () => {
    const game = tableGame(6);
    const rotated = {
      ...game,
      players: [...game.players.slice(2), ...game.players.slice(0, 2)].map((player) => ({ ...player })),
    };
    const layout = seatLayout(rotated.players);
    expect(layout[0].player.isHuman).toBe(true);
    expect(new Set(layout.map((entry) => `${entry.x.toFixed(3)},${entry.y.toFixed(3)}`)).size).toBe(6);
  });

  it('gives every seat a unique coordinate for 2, 6 and 9 players', () => {
    for (const size of [2, 6, 9] as const) {
      const layout = seatLayout(tableGame(size).players);
      const points = new Set(layout.map((entry) => `${entry.x.toFixed(3)},${entry.y.toFixed(3)}`));
      expect(points.size).toBe(size);
      for (const entry of layout) {
        expect(entry.x).toBeGreaterThanOrEqual(6);
        expect(entry.x).toBeLessThanOrEqual(94);
        expect(entry.y).toBeGreaterThanOrEqual(15);
        expect(entry.y).toBeLessThanOrEqual(85);
      }
    }
  });

  it('renders all nine seats as absolutely positioned cards with unique inline coordinates', () => {
    const html = renderToStaticMarkup(<PokerTable game={tableGame(9)} />);
    expect(html.match(/class="player-seat/g)).toHaveLength(9);
    expect(html).toContain('--seat-x:');
    expect(html).toContain('--seat-y:');
    expect(new Set(renderedPoints(html)).size).toBe(9);
    expect(html).toContain('data-seats="9"');
  });

  it('labels the nine-handed ring with traditional positions', () => {
    const game = tableGame(9);
    const context = {
      players: game.players,
      dealerSeat: game.dealerSeat,
      smallBlindSeat: game.smallBlindSeat,
      bigBlindSeat: game.bigBlindSeat,
    };
    expect(['BTN', 'SB', 'BB', 'UTG', 'UTG+1', 'MP', 'MP+1', 'HJ', 'CO']).toEqual(
      [0, 1, 2, 3, 4, 5, 6, 7, 8].map((seat) => positionLabelForSeat(context, seat)),
    );
  });
});

describe('settlement presentation', () => {
  function settledGame(): GameState {
    const game = tableGame(2);
    const [human, ai] = game.players;
    return {
      ...game,
      street: 'SETTLEMENT',
      actingSeat: null,
      communityCards: [
        createCard(13, 'spades'),
        createCard(12, 'spades'),
        createCard(11, 'spades'),
        createCard(2, 'diamonds'),
        createCard(3, 'clubs'),
      ],
      players: [
        { ...human, holeCards: [createCard(14, 'spades'), createCard(14, 'hearts')], folded: false },
        { ...ai, holeCards: [createCard(4, 'hearts'), createCard(5, 'hearts')], folded: false },
      ],
      pots: [{ amount: 900, eligiblePlayerIds: [human.id, ai.id], winnerPlayerIds: [human.id], awards: [{ playerId: human.id, amount: 900 }] }],
    };
  }

  it('highlights the winner, the best five cards and the winning amount', () => {
    const html = renderToStaticMarkup(<PokerTable game={settledGame()} />);
    expect(html.match(/player-seat--winner/g)).toHaveLength(1);
    expect(html.match(/data-winner="true"/g)).toHaveLength(1);
    expect(html).toContain('获胜');
    expect(html).toContain('你赢得 900');
    const winningCards = [...html.matchAll(/class="playing-card[^"]*playing-card--winning[^"]*" aria-label="([^"]+)"/g)].map((match) => match[1]);
    expect(new Set(winningCards)).toEqual(new Set(['A♠', 'A♥', 'K♠', 'Q♠', 'J♠']));
  });

  it('keeps the losing seat visible without the winning highlight', () => {
    const html = renderToStaticMarkup(<PokerTable game={settledGame()} />);
    expect(html).toContain(NAMES[1]);
    expect(html).not.toContain('本手未获胜');
    expect(html).toContain('player-seat--human');
  });

  it('keeps folded players on the felt and greys them out', () => {
    const game = tableGame(6);
    const folded = game.players.map((player, index) => index === 2 ? { ...player, folded: true, status: 'FOLDED' as const } : player);
    const html = renderToStaticMarkup(<PokerTable game={{ ...game, players: folded }} />);
    expect(html.match(/class="player-seat/g)).toHaveLength(6);
    expect(html.match(/player-seat--folded/g)).toHaveLength(1);
    expect(html).toContain(NAMES[2]);
    expect(html).toContain('已弃牌');
  });
});
