import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { CareerState } from '../../src/career/careerState';
import type { HandStatsFact } from '../../src/career/handStats';
import { createCareer } from '../../src/career/careerService';
import { CareerPage } from '../../src/pages/Career/CareerPage';
import { PlayerCoachPanel, PlayerStyleCard } from '../../src/components/PlayerCoach/PlayerCoach';

function fact(index: number): HandStatsFact {
  return {
    factKey: `coach-${index}`, careerId: 'career-coach', handId: `hand-${index}`, playerId: 'human', matchType: 'CASH', mode: 'STANDARD', tableLevel: 1, tableSize: 6, seat: 0, dealerSeat: 0,
    position: 'BTN', positionGroup: 'LATE', timestamp: '2026-10-01T00:00:00Z', startingHand: 'AA', bigBlind: 50, initialStack: 5000, effectiveStackBB: 100,
    result: 'WIN', hands: 1, wins: 1, splits: 0, partialWins: 0, losses: 0, playerNet: 100, playerNetBB: 2, finalPot: 200,
    vpip: index < 40 ? 1 : 0, pfr: index < 32 ? 1 : 0, vpipKnown: true, pfrKnown: true,
    foldPreflop: 0, threeBetOpportunity: 0, threeBet: 0, fourBetOpportunity: 0, fourBet: 0, allIn: 0, allInCall: 0,
    sawFlop: 0, sawTurn: 0, sawRiver: 0, showdown: 0, showdownWon: 0, wonWithoutShowdown: 1, showdownNetBB: 0, wonWithoutShowdownNetBB: 2,
  };
}

function career(facts: HandStatsFact[]): CareerState {
  return { ...createCareer('教练测试'), handStats: facts, handHistory: [] };
}


describe('AI player coach UI', () => {
  it('renders a live style card on the career page', () => {
    const html = renderToStaticMarkup(<CareerPage career={career(Array.from({ length: 100 }, (_, index) => fact(index)))} onEnterTable={() => undefined} onNavigate={() => undefined} />);
    expect(html).toContain('AI 打法画像');
    expect(html).toContain('松凶');
    expect(html).toContain('查看 AI 教练建议');
  });

  it('renders metrics and prioritized coaching evidence', () => {
    const html = renderToStaticMarkup(<PlayerCoachPanel career={career(Array.from({ length: 100 }, (_, index) => fact(index)))} matchType="CASH" mode="STANDARD" />);
    expect(html).toContain('AI 教练');
    expect(html).toContain('VPIP');
    expect(html).toContain('本周练习');
    expect(html).toContain('入池范围偏松');
    expect(html).toContain('100 手');
  });

  it('shows the sample warning instead of a hard style claim with no hands', () => {
    const html = renderToStaticMarkup(<PlayerStyleCard career={career([])} />);
    expect(html).toContain('样本不足');
    expect(html).toContain('先完成至少 50 手');
  });
});
