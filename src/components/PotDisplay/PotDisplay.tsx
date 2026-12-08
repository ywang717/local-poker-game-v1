import type { GameState } from '../../game/gameState';
import { ChipStack } from '../ChipStack/ChipStack';

export function PotDisplay({ game }: { game: GameState }) {
  const total = game.street === 'SETTLEMENT' ? game.pots.reduce((sum, pot) => sum + pot.amount, 0) : game.players.reduce((sum, player) => sum + player.handContribution, 0);
  return <section className="pot-display" aria-label="底池">
    <div className="pot-display__total">
      <ChipStack amount={total} />
      <div className="pot-display__amount">
        <span className="eyebrow">底池</span>
        <strong>{total.toLocaleString('zh-CN')}</strong>
      </div>
    </div>
    {game.pots.length > 0 && <div className="pot-display__pots">
      {game.pots.map((pot, index) => <span className="side-pot" key={`${index}-${pot.amount}`}>
        <ChipStack amount={pot.amount} size="small" />
        <span>{index === 0 ? '主池' : `边池 ${index}`} {pot.amount.toLocaleString('zh-CN')}{pot.winnerPlayerIds.length > 0 ? ` · ${pot.winnerPlayerIds.map((id) => game.players.find((player) => player.id === id)?.name ?? id).join('、')}` : ''}</span>
      </span>)}
    </div>}
  </section>;
}
