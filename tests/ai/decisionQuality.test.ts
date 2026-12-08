import { describe, expect, it } from 'vitest';
import { createExperienceReport, recordExperienceAction } from '../../src/ai/experienceMetrics';
import { runSimulation } from '../../src/simulation/runSimulation';
import type { GameMode } from '../../src/game/rules';

function run(mode: GameMode, hands: number) {
  const report = createExperienceReport();
  const simulation = runSimulation({
    mode, tableSize: 6, hands, difficulty: 3, seed: 0x3300_0000 + (mode === 'SHORT_DECK' ? 77 : 0),
    onAction: (context, action) => recordExperienceAction(report, {
      street: context.street, toCall: context.toCall, potAmount: context.potAmount,
      handId: context.handId, aiPlayerId: context.aiPlayerId, bigBlind: context.bigBlind,
      currentBet: context.currentBet, lastFullRaise: context.lastFullRaise,
      actionHistory: context.actionHistory, players: context.players, self: context.self,
    }, action),
  });
  return { simulation, metrics: report.metrics };
}

function percent(pair: { numerator: number; denominator: number }): number {
  return pair.denominator ? pair.numerator / pair.denominator * 100 : 0;
}

describe('AI decision-quality bands', () => {
  it('plays a controlled standard 6-max game without safety errors', () => {
    const { simulation, metrics } = run('STANDARD', 1_000);
    expect(simulation.handsCompleted).toBe(1_000);
    expect(simulation.illegalActions).toBe(0);
    expect(simulation.deadlocks).toBe(0);
    expect(simulation.chipConservationFailures).toBe(0);
    expect(percent(metrics.vpip)).toBeGreaterThan(20);
    expect(percent(metrics.vpip)).toBeLessThan(38);
    expect(percent(metrics.foldToThreeBet)).toBeGreaterThan(50);
    expect(percent(metrics.foldToThreeBet)).toBeLessThan(85);
    expect(percent(metrics.cBet)).toBeGreaterThan(30);
    expect(percent(metrics.cBet)).toBeLessThan(65);
    expect(percent(metrics.preflopAllIn)).toBeLessThan(5);
  }, 30_000);

  it('keeps short-deck aggression bounded and legal', () => {
    const { simulation, metrics } = run('SHORT_DECK', 600);
    expect(simulation.illegalActions).toBe(0);
    expect(simulation.deadlocks).toBe(0);
    expect(percent(metrics.vpip)).toBeGreaterThan(25);
    expect(percent(metrics.vpip)).toBeLessThan(50);
    expect(percent(metrics.foldToThreeBet)).toBeGreaterThan(40);
    expect(percent(metrics.foldToThreeBet)).toBeLessThan(85);
    expect(percent(metrics.cBet)).toBeGreaterThan(25);
    expect(percent(metrics.postflopAllIn)).toBeLessThan(10);
  }, 30_000);
});
