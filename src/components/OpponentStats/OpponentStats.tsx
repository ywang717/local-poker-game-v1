import type { GameState } from '../../game/gameState';
import type { PlayerModel } from '../../ai/playerModel';

const pct = (numerator: number, denominator: number): string => denominator > 0 ? `${Math.round(numerator / denominator * 100)}%` : '—';

export function OpponentStats({ game, models }: { game: GameState; models: Readonly<Record<string, PlayerModel>> }) {
  const opponents = game.players.filter((player) => !player.isHuman && models[player.id]);
  if (opponents.length === 0) return null;
  return <details className="opponent-stats" data-testid="opponent-stats">
    <summary>AI 对手统计（公开行动）</summary>
    <div className="opponent-stats__table" role="table" aria-label="AI 对手统计">
      <div className="opponent-stats__row opponent-stats__head" role="row"><span role="columnheader">玩家</span><span role="columnheader">手数</span><span role="columnheader">VPIP</span><span role="columnheader">PFR</span><span role="columnheader">3-Bet</span><span role="columnheader">弃牌率</span></div>
      {opponents.map((player) => {
        const model = models[player.id];
        return <div className="opponent-stats__row" role="row" key={player.id}>
          <span role="cell">{player.name}{player.folded ? '（已弃牌）' : ''}</span>
          <span role="cell">{model.handsObserved}</span>
          <span role="cell">{pct(model.vpipHands, model.handsObserved)}</span>
          <span role="cell">{pct(model.pfrHands, model.handsObserved)}</span>
          <span role="cell">{pct(model.threeBetCount, model.threeBetOpportunities)}</span>
          <span role="cell">{pct(model.foldToBetCount, model.facedBetCount)}</span>
        </div>;
      })}
    </div>
    <p className="opponent-stats__note">只统计本桌公开行动，不含底牌或未来牌；样本少时百分比波动大。</p>
  </details>;
}
