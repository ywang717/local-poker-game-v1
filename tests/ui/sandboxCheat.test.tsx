// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SettingsPage } from '../../src/pages/Settings/SettingsPage';
import { DEFAULT_SETTINGS, useSettingsStore } from '../../src/store/settingsStore';
import { SANDBOX_WIN_CODE } from '../../src/game/sandboxCheat';

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  useSettingsStore.setState(DEFAULT_SETTINGS);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  document.body.innerHTML = '';
  useSettingsStore.setState(DEFAULT_SETTINGS);
});

function input(value: string) {
  const element = host.querySelector<HTMLInputElement>('input[aria-label="作弊码"]')!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(element, value);
  element.dispatchEvent(new Event('input', { bubbles: true }));
  element.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('sandbox cheat code', () => {
  it('rejects an invalid code and enables the win-all cheat with wyhgood', async () => {
    await act(async () => root.render(<SettingsPage />));
    await act(async () => input('not-the-code'));
    await act(async () => (host.querySelector('button')! as HTMLButtonElement).click());
    expect(useSettingsStore.getState().sandboxWinAll).toBe(false);
    await act(async () => input(SANDBOX_WIN_CODE));
    const enable = [...host.querySelectorAll('button')].find((button) => button.textContent === '启用必胜模式')!;
    await act(async () => enable.click());
    expect(useSettingsStore.getState().sandboxWinAll).toBe(true);
    expect(useSettingsStore.getState().sandboxPerHand).toBe(true);
    const disable = [...host.querySelectorAll('button')].find((button) => button.textContent === '关闭必胜模式')!;
    await act(async () => disable.click());
    expect(useSettingsStore.getState().sandboxWinAll).toBe(false);
    expect(useSettingsStore.getState().sandboxPerHand).toBe(false);
  });
});
