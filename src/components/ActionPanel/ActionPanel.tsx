import { useEffect, useId, useMemo, useState } from 'react';
import { getLegalActions } from '../../game/betting';
import type { GameState, PlayerAction } from '../../game/gameState';
import { useSettingsStore } from '../../store/settingsStore';
import { ConfirmDialog } from '../ConfirmDialog/ConfirmDialog';

function formatChips(value: number): string {
  return value.toLocaleString('zh-CN');
}

export function ActionPanel({ game, playerId, onAction }: { game: GameState; playerId: string; onAction: (action: PlayerAction) => void }) {
  const legal = useMemo(() => getLegalActions(game, playerId), [game, playerId]);
  const player = game.players.find((entry) => entry.id === playerId);
  const raiseRule = legal.find((entry) => entry.kind === 'raise-to' || entry.kind === 'bet-to');
  const callRule = legal.find((entry) => entry.kind === 'call');
  const minAmount = raiseRule && 'minAmount' in raiseRule ? raiseRule.minAmount : null;
  const maxAmount = raiseRule && 'maxAmount' in raiseRule ? raiseRule.maxAmount : null;
  const amountInputId = useId();
  const sliderId = useId();
  const [amount, setAmount] = useState<number | null>(null);
  const [showAllInConfirm, setShowAllInConfirm] = useState(false);
  const allInConfirmation = useSettingsStore((state) => state.allInConfirmation);
  // Start each decision at the smallest legal raise instead of a stale 0 that
  // leaves the primary button disabled until the player discovers a preset.
  useEffect(() => { setAmount(minAmount); }, [game.handId, game.street, minAmount, maxAmount]);
  useEffect(() => { setShowAllInConfirm(false); }, [game.handId, game.street]);
  const submitRaise = Number.isSafeInteger(amount) && minAmount !== null && amount !== null && amount >= minAmount && amount <= (maxAmount ?? 0);
  const has = (kind: string) => legal.some((entry) => entry.kind === kind);
  const hasFold = has('fold');
  const hasCheck = has('check');
  const hasCall = has('call');
  const hasAllIn = has('all-in');
  const isActing = Boolean(player && game.actingSeat === player.seat);
  const actingPlayer = game.actingSeat === null ? undefined : game.players.find((entry) => entry.seat === game.actingSeat);
  const potAmount = game.players.reduce((sum, entry) => sum + entry.handContribution, 0);
  const toCall = hasCall && callRule && 'amount' in callRule
    ? callRule.amount
    : Math.max(0, game.currentBet - (player?.streetContribution ?? 0));
  const potOdds = toCall > 0 ? toCall / (potAmount + toCall) : 0;
  const startStack = game.handStartStacks?.[playerId];
  const opponentStacks = game.players
    .filter((entry) => entry.id !== playerId && !entry.folded)
    .map((entry) => game.handStartStacks?.[entry.id])
    .filter((stack): stack is number => typeof stack === 'number');
  const effectiveStack = startStack !== undefined && opponentStacks.length > 0
    ? Math.min(startStack, Math.max(...opponentStacks))
    : player?.stack ?? 0;
  const effectiveBb = game.bigBlind > 0 ? Math.round((effectiveStack / game.bigBlind) * 10) / 10 : 0;
  const clampRaise = (value: number): number | null => {
    if (minAmount === null) return null;
    return Math.max(minAmount, Math.min(maxAmount ?? minAmount, Math.round(value)));
  };
  const sliderValue = minAmount === null ? 0 : clampRaise(amount ?? minAmount) ?? minAmount;
  const quickBet = (fraction: number) => {
    if (minAmount === null || maxAmount === null) return;
    // A pot-sized raise targets the current bet plus the pot after calling.
    const potAfterCall = potAmount + Math.max(0, game.currentBet - (player?.streetContribution ?? 0));
    const base = game.currentBet + Math.round(potAfterCall * fraction);
    setAmount(Math.max(minAmount, Math.min(maxAmount, base)));
  };
  const submit = () => {
    if (!raiseRule || minAmount === null || amount === null) return;
    onAction({ kind: raiseRule.kind, amount });
  };
  const requestAllIn = () => {
    if (!hasAllIn) return;
    if (!allInConfirmation) { onAction({ kind: 'all-in' }); return; }
    setShowAllInConfirm(true);
  };
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;
      if (showAllInConfirm) return;
      const key = event.key.toLowerCase();
      if (key === 'f' && hasFold) {
        event.preventDefault();
        onAction({ kind: 'fold' });
      } else if (key === 'c') {
        if (hasCall) {
          event.preventDefault();
          onAction({ kind: 'call' });
        } else if (hasCheck) {
          event.preventDefault();
          onAction({ kind: 'check' });
        }
      } else if (key === 'r' && submitRaise && raiseRule) {
        event.preventDefault();
        submit();
      } else if (key === 'a' && hasAllIn) {
        event.preventDefault();
        requestAllIn();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  });
  const raiseTitle = submitRaise && amount !== null
    ? `加注到 ${formatChips(amount)}（快捷键 R）`
    : isActing ? '快捷键 R' : '等待对手行动';
  return <section className="action-panel" aria-label="操作区">
    <div className="action-summary" aria-label="行动摘要">
      {isActing ? <>
        <span className="action-summary__item">底池赔率 <strong>{Math.round(potOdds * 100)}%</strong></span>
        <span className="action-summary__item">有效筹码 <strong>{effectiveBb.toLocaleString('zh-CN')}</strong> BB</span>
        {toCall > 0 && <span className="action-summary__item action-summary__call">跟注 <strong>{formatChips(toCall)}</strong></span>}
      </> : <span className="action-summary__waiting">等待 {actingPlayer?.name ?? '对手'} 行动</span>}
    </div>
    <button className="button button--secondary" disabled={!hasFold} title="快捷键 F" onClick={() => onAction({ kind: 'fold' })}>弃牌</button>
    <button className="button button--muted" disabled={!hasCheck} title="快捷键 C" onClick={() => onAction({ kind: 'check' })}>过牌</button>
    <button className="button button--muted" aria-label="跟注" disabled={!hasCall} title="快捷键 C" onClick={() => onAction({ kind: 'call' })}>跟注{toCall > 0 ? ` ${formatChips(toCall)}` : ''}</button>
    <div className="raise-control">
      <div className="raise-control__header">
        <label htmlFor={amountInputId}>下注金额</label>
        <span className="raise-control__range">{minAmount === null ? '—' : `${formatChips(minAmount)}–${formatChips(maxAmount ?? minAmount)}`}</span>
      </div>
      <input
        id={amountInputId}
        aria-label="下注金额"
        type="number"
        inputMode="numeric"
        min={minAmount ?? 0}
        max={maxAmount ?? 0}
        value={amount ?? ''}
        onChange={(event) => setAmount(event.target.value === '' ? null : Number(event.target.value))}
        onKeyDown={(event) => { if (event.key === 'Enter' && submitRaise) submit(); }}
      />
      <input
        id={sliderId}
        className="raise-slider"
        aria-label="加注金额滑块"
        type="range"
        min={minAmount ?? 0}
        max={maxAmount ?? minAmount ?? 0}
        step={1}
        value={sliderValue}
        disabled={minAmount === null}
        onChange={(event) => setAmount(clampRaise(Number(event.target.value)))}
      />
      <div className="quick-bets" role="group" aria-label="快捷下注">
        {[[1 / 3, '1/3 底池'], [1 / 2, '1/2 底池'], [2 / 3, '2/3 底池'], [1, '1 倍底池']].map(([fraction, label]) => <button type="button" className="quick-bet" key={label as string} disabled={minAmount === null} onClick={() => quickBet(fraction as number)}>{label as string}</button>)}
      </div>
    </div>
    <button className="button button--primary" aria-label="加注" title={raiseTitle} disabled={!submitRaise} onClick={submit}>加注{submitRaise && amount !== null ? `到 ${formatChips(amount)}` : ''}</button>
    <button className="button button--dark" aria-label="全下" title="快捷键 A" disabled={!hasAllIn} onClick={requestAllIn}>全下 <small>ALL-IN</small></button>
    {showAllInConfirm && <ConfirmDialog
      title="确认全下？"
      description={`你将投入全部 ${formatChips(player?.stack ?? 0)} 筹码。`}
      confirmLabel="确认全下"
      cancelLabel="取消"
      tone="danger"
      onConfirm={() => { setShowAllInConfirm(false); onAction({ kind: 'all-in' }); }}
      onCancel={() => setShowAllInConfirm(false)}
    />}
  </section>;
}
