import type { PlayerState } from '../../game/gameState';

export type SeatPoint = { x: number; y: number };

export type SeatLayoutEntry = SeatPoint & {
  player: PlayerState;
  /** Position in the ring after the human was rotated to index 0. */
  index: number;
};

/** Context needed to label a seat with a traditional position name. */
export type SeatPositionContext = {
  players: readonly PlayerState[];
  dealerSeat: number;
  smallBlindSeat: number | null;
  bigBlindSeat: number | null;
};

const RING_RADIUS_X = 44;
const RING_RADIUS_Y = 35;
// Nine-handed rings need three seats on each vertical side. Keep the top and
// bottom seats at 15%/85% and spread the side seats so their cards do not touch.
const NINE_HAND_Y = [85, 78, 53, 26, 15, 15, 26, 53, 78] as const;

/**
 * Evenly spaced seats on an ellipse. Index 0 sits at the bottom centre (the
 * human seat), and the ring runs counter-clockwise, which is how the table is
 * read on screen.
 */
export function seatCoordinates(index: number, count: number): SeatPoint {
  const total = Math.max(1, count);
  const angle = Math.PI / 2 - (2 * Math.PI * index) / total;
  return {
    x: 50 + RING_RADIUS_X * Math.cos(angle),
    y: total === 9 ? NINE_HAND_Y[index] : 50 + RING_RADIUS_Y * Math.sin(angle),
  };
}

/**
 * Sort seats by their engine seat number and rotate the human to index 0 so
 * the local player always sits at the bottom of the table.
 */
export function orderPlayersForSeats(players: readonly PlayerState[]): PlayerState[] {
  const sorted = [...players].sort((left, right) => left.seat - right.seat);
  const humanIndex = sorted.findIndex((player) => player.isHuman);
  if (humanIndex <= 0) return sorted;
  return [...sorted.slice(humanIndex), ...sorted.slice(0, humanIndex)];
}

/** Pure ring layout: player order + unique `{x,y}` percentages. */
export function seatLayout(players: readonly PlayerState[]): SeatLayoutEntry[] {
  const ordered = orderPlayersForSeats(players);
  return ordered.map((player, index) => ({ player, index, ...seatCoordinates(index, ordered.length) }));
}

// Ordinary position names in action order after the big blind. Heads-up and
// three-handed rings have fewer non-blind seats, so each count gets the labels
// conventionally used for it.
const POSITIONS_AFTER_BIG_BLIND: Readonly<Record<number, readonly string[]>> = {
  1: ['CO'],
  2: ['HJ', 'CO'],
  3: ['UTG', 'HJ', 'CO'],
  4: ['UTG', 'MP', 'HJ', 'CO'],
  5: ['UTG', 'UTG+1', 'MP', 'HJ', 'CO'],
  6: ['UTG', 'UTG+1', 'MP', 'MP+1', 'HJ', 'CO'],
};

/** Traditional position label (BTN/SB/BB/UTG/CO/...) for one seat. */
export function positionLabelForSeat(context: SeatPositionContext, seat: number): string | null {
  if (seat === context.dealerSeat) return 'BTN';
  if (seat === context.smallBlindSeat) return 'SB';
  if (seat === context.bigBlindSeat) return 'BB';
  const ring = [...context.players].sort((left, right) => left.seat - right.seat);
  const count = ring.length - 3;
  if (count <= 0) return null;
  const names = POSITIONS_AFTER_BIG_BLIND[count];
  if (!names) return null;
  const bigBlindIndex = ring.findIndex((player) => player.seat === context.bigBlindSeat);
  const playerIndex = ring.findIndex((player) => player.seat === seat);
  if (bigBlindIndex < 0 || playerIndex < 0) return null;
  const offset = (playerIndex - bigBlindIndex - 1 + ring.length) % ring.length;
  return names[offset] ?? null;
}
