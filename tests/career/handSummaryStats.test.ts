import { describe, expect, it } from 'vitest';
import type { ActionRecord } from '../../src/game/gameState';
import { isHumanAllInCall } from '../../src/career/handHistory';

const record = (overrides: Partial<ActionRecord>): ActionRecord => ({
  playerId: 'human', street: 'RIVER', action: 'all-in', amount: 100, totalTo: 100, ...overrides,
});

describe('all-in call classification', () => {
  it('does not count an all-in raise as an all-in call', () => {
    expect(isHumanAllInCall([record({ action: 'all-in', isAllInCall: false, amount: 100, stackBeforeAction: 100 })])).toBe(false);
  });

  it('counts an explicit all-in call', () => {
    expect(isHumanAllInCall([record({ action: 'all-in', isAllInCall: true, amount: 100, stackBeforeAction: 100 })])).toBe(true);
  });

  it('counts a legacy call that used the last chips', () => {
    expect(isHumanAllInCall([record({ action: 'call', amount: 50, stackBeforeAction: 50 })])).toBe(true);
  });
});
