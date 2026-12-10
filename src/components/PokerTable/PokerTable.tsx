import { useMemo } from 'react';
import type { ActionRecord, GameState } from '../../game/gameState';
import { evaluateHand } from '../../game/handEvaluator';
import { CommunityCards } from '../CommunityCards/CommunityCards';
import { PotDisplay } from '../PotDisplay/PotDisplay';
import { useSettingsStore } from '../../store/settingsStore';
import { PlayerSeat } from './PlayerSeat';
import { seatLayout } from './seatLayout';

export function PokerTable({ game }: { game: GameState }) {
  const showdown = game.street === 'SHOWDOWN' || game.street === 'SETTLEMENT';
  const autoShowWinningHand = useSettingsStore((state) => state.autoShowWinningHand);
  const human = game.players.find((player) => player.isHuman);
  // Keep folded seats on desktop so the ring does not jump; the phone
  // breakpoint hides them to preserve the compact mobile table.
  const layout = useMemo(() => seatLayout(game.players), [game.players]);
  // One pass per render instead of scanning the reversed history twice per seat.
  const latestActions = useMemo(() => {
    const byPlayer = new Map<string, { action: ActionRecord; index: number }>();
    game.actionHistory.forEach((action, index) => { byPlayer.set(action.playerId, { action, index }); });
    return byPlayer;
  }, [game.actionHistory]);
  // Settlement awards drive both the winner glow and the winning-card highlight.
  const awards = useMemo(() => {
    const byPlayer = new Map<string, number>();
    for (const pot of game.pots) {
      for (const award of pot.awards) byPlayer.set(award.playerId, (byPlayer.get(award.playerId) ?? 0) + award.amount);
    }
    return byPlayer;
  }, [game.pots]);
  const winners = useMemo(() => new Set([...awards.entries()].filter(([, amount]) => amount > 0).map(([playerId]) => playerId)), [awards]);
  const handInfo = useMemo(() => {
    const byPlayer = new Map<string, { labelZh: string; cardIds: ReadonlySet<string> }>();
    if (!showdown || game.communityCards.length < 5) return byPlayer;
    for (const player of game.players) {
      if (player.folded || player.holeCards.length !== 2) continue;
      try {
        const evaluation = evaluateHand(player.holeCards, game.communityCards, game.mode);
        byPlayer.set(player.id, { labelZh: evaluation.labelZh, cardIds: new Set(evaluation.bestFive.map((card) => card.id)) });
      } catch {
        // A malformed legacy snapshot should never break the table.
      }
    }
    return byPlayer;
  }, [game.communityCards, game.mode, game.players, showdown]);
  const winningCardIds = useMemo(() => {
    const ids = new Set<string>();
    for (const winnerId of winners) {
      const info = handInfo.get(winnerId);
      if (info) for (const cardId of info.cardIds) ids.add(cardId);
    }
    return ids;
  }, [handInfo, winners]);
  const humanAward = human ? awards.get(human.id) ?? 0 : 0;
  const settled = game.street === 'SETTLEMENT';
  const humanActing = Boolean(human && !human.folded && game.actingSeat === human.seat);
  const streetLabel = ({ PRE_FLOP: '翻牌前', FLOP: '翻牌', TURN: '转牌', RIVER: '河牌', SHOWDOWN: '摊牌', SETTLEMENT: '结算' })[game.street];
  return <main className="poker-table" aria-label="牌桌" data-street={game.street} data-seats={layout.length} data-side-pots={game.pots.length > 0 ? 'true' : undefined}>
    <div className="table-header">
      <span>{streetLabel}</span>
      <span>第 {game.handNumber} 手</span>
    </div>
    <div className="seat-grid">
      {layout.map(({ player, x, y }) => {
        const latest = latestActions.get(player.id);
        const info = handInfo.get(player.id);
        return <PlayerSeat
          key={player.id}
          game={game}
          player={player}
          point={{ x, y }}
          latestAction={latest?.action}
          actionKey={latest?.index}
          showdown={showdown}
          isWinner={winners.has(player.id)}
          winningCardIds={winners.has(player.id) ? winningCardIds : undefined}
          handLabel={autoShowWinningHand ? info?.labelZh : undefined}
        />;
      })}
    </div>
    <section className="table-center">
      <CommunityCards cards={game.communityCards} highlightedIds={winningCardIds} />
      <PotDisplay game={game} />
      {settled && autoShowWinningHand && <div className="showdown-summary" aria-live="polite">{humanAward > 0 ? `你赢得 ${humanAward.toLocaleString('zh-CN')}` : '本手未获胜'}</div>}
      <p className="sr-only" role="status" aria-live="polite">{humanActing ? '轮到你行动' : ''}</p>
    </section>
  </main>;
}
