// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActionPanel } from '../../src/components/ActionPanel/ActionPanel';
import { CashBuyInModal } from '../../src/components/CashBuyInModal/CashBuyInModal';
import { createDeck } from '../../src/game/cards';
import { createTable, startHand } from '../../src/game/gameEngine';
import type { GameState } from '../../src/game/gameState';
import { useSettingsStore } from '../../src/store/settingsStore';

function headsUpGame(): GameState {
  const table = createTable({
    mode: 'STANDARD',
    tableSize: 2,
    smallBlind: 25,
    bigBlind: 50,
    dealerSeat: 0,
    players: [
      { id: 'human', name: '玩家', seat: 0, stack: 5_000, isHuman: true },
      { id: 'ai', name: 'AI', seat: 1, stack: 5_000 },
    ],
  });
  return startHand(table, createDeck('STANDARD'));
}

function setInputValue(input: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

function findButton(text: string): HTMLButtonElement {
  const button = [...document.querySelectorAll('button')].find((entry) => entry.textContent?.includes(text));
  if (!button) throw new Error(`Missing button ${text}`);
  return button as HTMLButtonElement;
}

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  useSettingsStore.setState({ allInConfirmation: true });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  document.body.innerHTML = '';
  useSettingsStore.setState({ allInConfirmation: true });
});

async function pressKey(target: EventTarget, key: string) {
  await act(async () => { target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })); });
}


describe('action panel raise input', () => {
  it('starts at the minimum legal raise instead of a disabled zero', async () => {
    const game = headsUpGame();
    await act(async () => root.render(<ActionPanel game={game} playerId="human" onAction={() => undefined} />));
    const input = host.querySelector('input')!;
    expect(input.value).toBe('100');
    expect(input.labels?.[0]?.textContent).toBe('下注金额');
    expect(findButton('加注').disabled).toBe(false);
  });

  it('submits the pot-sized quick bet and resets on the next hand', async () => {
    const game = headsUpGame();
    const onAction = vi.fn();
    await act(async () => root.render(<ActionPanel game={game} playerId="human" onAction={onAction} />));
    await act(async () => findButton('1 倍底池').click());
    expect((host.querySelector('input') as HTMLInputElement).value).toBe('150');
    await act(async () => findButton('加注').click());
    expect(onAction).toHaveBeenCalledWith({ kind: 'raise-to', amount: 150 });
    await act(async () => root.render(<ActionPanel game={{ ...game, handId: 'next-hand' }} playerId="human" onAction={onAction} />));
    expect((host.querySelector('input') as HTMLInputElement).value).toBe('100');
  });

  it('submits a valid typed amount with Enter and rejects a fractional chip', async () => {
    const game = headsUpGame();
    const onAction = vi.fn();
    await act(async () => root.render(<ActionPanel game={game} playerId="human" onAction={onAction} />));
    const input = host.querySelector('input')!;
    await act(async () => setInputValue(input, '150.5'));
    expect(findButton('加注').disabled).toBe(true);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(onAction).not.toHaveBeenCalled();
    await act(async () => setInputValue(input, '150'));
    expect(findButton('加注').disabled).toBe(false);
    await act(async () => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    expect(onAction).toHaveBeenCalledWith({ kind: 'raise-to', amount: 150 });
  });

  it('shows no actionable raise while an AI seat is thinking', async () => {
    const game = { ...headsUpGame(), actingSeat: 1 };
    await act(async () => root.render(<ActionPanel game={game} playerId="human" onAction={() => undefined} />));
    expect((host.querySelector('input') as HTMLInputElement).value).toBe('');
    expect(findButton('加注').disabled).toBe(true);
    expect(findButton('1/2 底池').disabled).toBe(true);
  });
});

describe('cash buy-in dialog focus', () => {
  it('focuses inside the dialog, closes on Escape, and restores focus', async () => {
    const trigger = document.createElement('button');
    trigger.textContent = '买入';
    document.body.append(trigger);
    trigger.focus();
    const onClose = vi.fn();
    await act(async () => root.render(<CashBuyInModal level={1} tableStack={2_000} currentFunds={10_000} pending={false} onConfirm={() => undefined} onClose={onClose} />));
    const dialog = host.querySelector('[role="dialog"]')!;
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(findButton('关闭')).toBeTruthy();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(onClose).toHaveBeenCalledTimes(1);
    const focusable = [...dialog.querySelectorAll<HTMLButtonElement>('button:not([disabled])')];
    focusable.at(-1)!.focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    expect(document.activeElement).toBe(focusable[0]);
    await act(async () => root.render(null));
    expect(document.activeElement).toBe(trigger);
  });
});

describe('action panel summary and raise controls', () => {
  it('shows the call amount and pot odds without a BB stack label', async () => {
    const game = headsUpGame();
    await act(async () => root.render(<ActionPanel game={game} playerId="human" onAction={() => undefined} />));
    const call = host.querySelector<HTMLButtonElement>('button[aria-label="跟注"]')!;
    expect(call.textContent).toBe('跟注 25');
    const summary = host.querySelector('.action-summary')!;
    expect(summary.textContent).toContain('底池赔率');
    expect(summary.textContent).toContain('25%');
    expect(summary.textContent).not.toContain('BB');
    expect(summary.textContent).toContain('跟注 25');
  });

  it('says who the table is waiting for when it is not the human turn', async () => {
    const game = { ...headsUpGame(), actingSeat: 1 };
    await act(async () => root.render(<ActionPanel game={game} playerId="human" onAction={() => undefined} />));
    expect(host.querySelector('.action-summary')?.textContent).toContain('等待 AI 行动');
    expect(host.querySelector('button[aria-label="跟注"]')?.hasAttribute('disabled')).toBe(true);
  });

  it('uses the fixed pot-fraction presets alongside the desktop slider', async () => {
    const game = headsUpGame();
    await act(async () => root.render(<ActionPanel game={game} playerId="human" onAction={() => undefined} />));
    for (const label of ['1/3 底池', '1/2 底池', '2/3 底池', '1 倍底池']) {
      expect(findButton(label)).toBeTruthy();
      expect(findButton(label).disabled).toBe(false);
    }
    const number = host.querySelector<HTMLInputElement>('input[type="number"]')!;
    await act(async () => findButton('1/3 底池').click());
    const oneThird = Number(number.value);
    expect(oneThird).toBeGreaterThanOrEqual(100);
    expect(oneThird).toBeLessThanOrEqual(5000);
    await act(async () => findButton('1 倍底池').click());
    expect(Number(number.value)).toBeGreaterThanOrEqual(oneThird);
  });

  it('keeps the desktop slider and the number input in sync', async () => {
    const game = headsUpGame();
    await act(async () => root.render(<ActionPanel game={game} playerId="human" onAction={() => undefined} />));
    const number = host.querySelector<HTMLInputElement>('input[type="number"]')!;
    const slider = host.querySelector<HTMLInputElement>('input[type="range"]')!;
    expect(slider.value).toBe('100');
    await act(async () => setInputValue(number, '150'));
    expect(slider.value).toBe('150');
    await act(async () => setInputValue(slider, '999999'));
    expect(number.value).toBe('5000');
    expect(slider.value).toBe('5000');
  });

  it('confirms an all-in through an accessible dialog before acting', async () => {
    const game = headsUpGame();
    const onAction = vi.fn();
    await act(async () => root.render(<ActionPanel game={game} playerId="human" onAction={onAction} />));
    await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="全下"]')!.click());
    const dialog = host.querySelector('[role="alertdialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog!.textContent).toContain('确认全下');
    expect(onAction).not.toHaveBeenCalled();
    await act(async () => findButton('取消').click());
    expect(host.querySelector('[role="alertdialog"]')).toBeNull();
    await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="全下"]')!.click());
    await act(async () => findButton('确认全下').click());
    expect(onAction).toHaveBeenCalledWith({ kind: 'all-in' });
    expect(host.querySelector('[role="alertdialog"]')).toBeNull();
  });

  it('executes an all-in immediately when confirmation is disabled', async () => {
    useSettingsStore.setState({ allInConfirmation: false });
    const game = headsUpGame();
    const onAction = vi.fn();
    await act(async () => root.render(<ActionPanel game={game} playerId="human" onAction={onAction} />));
    await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="全下"]')!.click());
    expect(onAction).toHaveBeenCalledWith({ kind: 'all-in' });
    expect(host.querySelector('[role="alertdialog"]')).toBeNull();
  });
});

describe('action panel keyboard shortcuts', () => {
  it('supports F / C / R / A while the page has focus', async () => {
    const game = headsUpGame();
    const onAction = vi.fn();
    await act(async () => root.render(<ActionPanel game={game} playerId="human" onAction={onAction} />));
    await pressKey(document, 'f');
    expect(onAction).toHaveBeenLastCalledWith({ kind: 'fold' });
    await pressKey(document, 'c');
    expect(onAction).toHaveBeenLastCalledWith({ kind: 'call' });
    await pressKey(document, 'r');
    expect(onAction).toHaveBeenLastCalledWith({ kind: 'raise-to', amount: 100 });
    await pressKey(document, 'a');
    expect(host.querySelector('[role="alertdialog"]')).not.toBeNull();
    await act(async () => findButton('确认全下').click());
    expect(onAction).toHaveBeenLastCalledWith({ kind: 'all-in' });
  });

  it('does not fire shortcuts while the raise input is being typed in', async () => {
    const game = headsUpGame();
    const onAction = vi.fn();
    await act(async () => root.render(<ActionPanel game={game} playerId="human" onAction={onAction} />));
    const number = host.querySelector<HTMLInputElement>('input[type="number"]')!;
    number.focus();
    await pressKey(number, 'f');
    await pressKey(number, 'c');
    await pressKey(number, 'r');
    expect(onAction).not.toHaveBeenCalled();
  });

  it('shows shortcut hints in button titles', async () => {
    const game = headsUpGame();
    await act(async () => root.render(<ActionPanel game={game} playerId="human" onAction={() => undefined} />));
    expect(host.querySelector('button[aria-label="全下"]')?.getAttribute('title')).toContain('A');
    expect(findButton('弃牌').getAttribute('title')).toContain('F');
    expect(findButton('过牌').getAttribute('title')).toContain('C');
    expect(host.querySelector('button[aria-label="加注"]')?.getAttribute('title')).toContain('R');
  });
});

it('blocks table shortcuts while another modal is open', async () => {
  const onAction = vi.fn();
  await act(async () => root.render(<><ActionPanel game={headsUpGame()} playerId="human" onAction={onAction} /><section role="dialog" aria-modal="true"><button>关闭</button></section></>));
  await pressKey(findButton('关闭'), 'f');
  expect(onAction).not.toHaveBeenCalled();
});

it.each(['raise', 'call'])('confirms a stack-exhausting %s before committing chips', async kind => {
  const game = headsUpGame();
  if (kind === 'call') game.players[0].stack = 25;
  const onAction = vi.fn();
  await act(async () => root.render(<ActionPanel game={game} playerId="human" onAction={onAction} />));
  if (kind === 'raise') await act(async () => setInputValue(host.querySelector('input')!, '5000'));
  await pressKey(document, kind === 'raise' ? 'r' : 'c');
  expect(onAction).not.toHaveBeenCalled();
  await act(async () => findButton('确认全下').click());
  expect(onAction).toHaveBeenCalledExactlyOnceWith({ kind: 'all-in' });
});
