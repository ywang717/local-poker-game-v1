import type { CSSProperties } from 'react';
import type { ActionRecord, GameState, PlayerState } from '../../game/gameState';
import { PlayingCard } from '../PlayingCard/PlayingCard';
import { PlayerActionBadge } from '../PlayerActionBadge/PlayerActionBadge';
import { presentPlayerAction } from '../../game/actionPresentation';
import { positionLabelForSeat, type SeatPoint } from './seatLayout';

export type PlayerSeatProps = {
  game: GameState;
  player: PlayerState;
  point: SeatPoint;
  latestAction?: ActionRecord;
  /** Changes only when a new action appears, so the badge animation replays. */
  actionKey?: number;
  showdown: boolean;
  isWinner: boolean;
  /** Card ids from the winning hand's best five. */
  winningCardIds?: ReadonlySet<string>;
  handLabel?: string;
};

export function PlayerSeat({ game, player, point, latestAction, actionKey, showdown, isWinner, winningCardIds, handLabel }: PlayerSeatProps) {
  const position = positionLabelForSeat({
    players: game.players,
    dealerSeat: game.dealerSeat,
    smallBlindSeat: game.smallBlindSeat,
    bigBlindSeat: game.bigBlindSeat,
  }, player.seat);
  const revealCards = player.isHuman || (showdown && !player.folded);
  const status = player.folded
    ? '已弃牌'
    : isWinner
      ? '获胜'
      : player.allIn
        ? '全下'
        : game.actingSeat === player.seat
          ? player.isHuman ? '轮到你行动' : '思考中'
          : '等待';
  const classes = [
    'player-seat',
    player.isHuman ? 'player-seat--human' : '',
    game.actingSeat === player.seat && !player.folded ? 'player-seat--acting' : '',
    player.folded ? 'player-seat--folded' : '',
    player.allIn && !player.folded ? 'player-seat--all-in' : '',
    isWinner ? 'player-seat--winner' : '',
  ].filter(Boolean).join(' ');
  const actionPresentation = latestAction ? presentPlayerAction(latestAction) : null;
  const ariaLabel = [
    player.name,
    `筹码 ${player.stack.toLocaleString('zh-CN')}`,
    status,
    player.streetContribution > 0 ? `本轮下注 ${player.streetContribution.toLocaleString('zh-CN')}` : '',
    position ? `位置 ${position}` : '',
  ].filter(Boolean).join('，');
  return <article
    className={classes}
    style={{ '--seat-x': `${point.x.toFixed(2)}%`, '--seat-y': `${point.y.toFixed(2)}%` } as CSSProperties}
    aria-label={ariaLabel}
    data-player-id={player.id}
    data-seat={player.seat}
    data-winner={isWinner ? 'true' : undefined}
  >
    <div className="avatar" aria-hidden="true">{player.name.slice(0, 1)}</div>
    <div className="seat-identity">
      <strong className="seat-name" title={player.name}>{player.name}</strong>
      <span className="seat-meta" title={`筹码 ${player.stack.toLocaleString('zh-CN')}`}><span className="seat-chips">{player.stack.toLocaleString('zh-CN')}</span>{actionPresentation && !player.folded && <span className="seat-action-text"> · {actionPresentation.label}{actionPresentation.amountLabel && <span className="seat-action-text__amount"> {actionPresentation.amountLabel}</span>}</span>}</span>
      {player.streetContribution > 0 && <span className="seat-contribution">本轮下注 {player.streetContribution.toLocaleString('zh-CN')}</span>}
    </div>
    <div className="seat-badges">
      {position && <span className={`seat-position${position === 'BTN' ? ' seat-position--dealer' : ''}`}>{position}</span>}
      {player.seat === game.dealerSeat && <span className="seat-badge seat-badge--dealer" title="庄家">D</span>}
      {player.seat === game.smallBlindSeat && position !== 'SB' && <span className="seat-badge seat-badge--blind" title="小盲">SB</span>}
      {player.seat === game.bigBlindSeat && position !== 'BB' && <span className="seat-badge seat-badge--blind" title="大盲">BB</span>}
      {player.allIn && !player.folded && <span className="seat-badge seat-badge--all-in">全下</span>}
      {isWinner && <span className="seat-winner-badge">获胜</span>}
    </div>
    <div className="seat-status">{status}</div>
    {!player.folded && <div className="hole-cards">
      {revealCards
        ? player.holeCards.map((card) => <PlayingCard card={card} highlighted={winningCardIds?.has(card.id)} key={card.id} />)
        : player.holeCards.map((card) => <PlayingCard hidden key={card.id} />)}
    </div>}
    {latestAction && <PlayerActionBadge key={actionKey ?? `${latestAction.street}-${latestAction.action}-${latestAction.totalTo}`} action={latestAction} />}
    {handLabel && <span className="seat-hand-category">{handLabel}</span>}
  </article>;
}
