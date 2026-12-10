import { useRef, useState } from 'react';
import { useSettingsStore } from '../../store/settingsStore';
import { loadCareer, saveCareer } from '../../storage/saveSystem';
import type { CareerState } from '../../career/careerState';
import { SANDBOX_WIN_CODE } from '../../game/sandboxCheat';

export function SettingsPage({ onSandboxCredit }: { onSandboxCredit?: () => void } = {}) {
  const settings = useSettingsStore();
  const update = (patch: Parameters<typeof settings.updateSettings>[0]) => { settings.updateSettings(patch); void settings.save(); };
  const fileRef = useRef<HTMLInputElement>(null);
  const [pendingImport, setPendingImport] = useState<CareerState | null>(null);
  const [backupMessage, setBackupMessage] = useState('');
  const [cheatCode, setCheatCode] = useState('');
  const [cheatMessage, setCheatMessage] = useState('');
  const enableCheat = () => {
    if (cheatCode.trim().toLowerCase() !== SANDBOX_WIN_CODE) {
      setCheatMessage('作弊码无效。');
      return;
    }
    update({ sandboxWinAll: true, sandboxPerHand: true });
    setCheatMessage('必胜模式已启用：下一手起生效，每手 +30,000。');
  };
  const disableCheat = () => {
    update({ sandboxWinAll: false, sandboxPerHand: false });
    setCheatMessage('必胜模式已关闭。');
  };
  const exportBackup = async () => {
    const result = await loadCareer();
    if (!result.career) { setBackupMessage('还没有可导出的生涯存档。'); return; }
    const payload = { format: 'local-poker-game-backup-v1', exportedAt: new Date().toISOString(), career: result.career, settings: useSettingsStore.getState() };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = `poker-career-${new Date().toISOString().slice(0, 10)}.json`; link.click();
    URL.revokeObjectURL(url);
    setBackupMessage('备份文件已导出。');
  };
  const readBackup = async (file: File | undefined) => {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as { format?: string; career?: CareerState };
      if (parsed.format !== 'local-poker-game-backup-v1' || !parsed.career || typeof parsed.career.nickname !== 'string') throw new Error('格式不一致');
      setPendingImport(parsed.career);
      setBackupMessage('备份已读取，确认后才会覆盖当前生涯。');
    } catch { setBackupMessage('无法读取：不是有效的本地扑克备份文件。'); }
  };
  const importBackup = async () => {
    if (!pendingImport) return;
    await saveCareer(pendingImport);
    setPendingImport(null);
    setBackupMessage('导入完成，正在重新载入…');
    window.location.reload();
  };
  return <section className="page"><p className="eyebrow">设置</p><h2>游戏设置</h2><div className="settings-list"><label>音效 <input type="checkbox" checked={settings.soundEnabled} onChange={(event) => update({ soundEnabled: event.target.checked })} /></label><label>动画速度 <select value={settings.animationSpeed} onChange={(event) => update({ animationSpeed: event.target.value as typeof settings.animationSpeed })}><option value="NORMAL">正常</option><option value="FAST">快速</option><option value="INSTANT">极快</option></select></label><label>AI 速度 <select value={settings.aiSpeed} onChange={(event) => update({ aiSpeed: event.target.value as typeof settings.aiSpeed })}><option value="NORMAL">正常</option><option value="2X">2X</option><option value="INSTANT">极速</option></select></label><label>All-in 二次确认 <input type="checkbox" checked={settings.allInConfirmation} onChange={(event) => update({ allInConfirmation: event.target.checked })} /></label><label>自动显示获胜牌 <input type="checkbox" checked={settings.autoShowWinningHand} onChange={(event) => update({ autoShowWinningHand: event.target.checked })} /></label><label>短牌规则提示 <input type="checkbox" checked={settings.shortDeckNotice} onChange={(event) => update({ shortDeckNotice: event.target.checked })} /></label></div><section className="sandbox-panel" aria-labelledby="sandbox-heading"><h3 id="sandbox-heading">沙盒作弊（仅本地）</h3><p className="starting-hand-note">仅影响本机存档，不计入正常统计；用于本地测试。</p><label>每手结算 +30,000（100 手 = 3,000,000）<input type="checkbox" checked={settings.sandboxPerHand} onChange={(event) => update({ sandboxPerHand: event.target.checked })} /></label><label>作弊码 <input type="text" aria-label="作弊码" value={cheatCode} onChange={(event) => setCheatCode(event.target.value)} placeholder="输入作弊码" /></label><div className="sandbox-actions"><button type="button" className="button button--primary" onClick={enableCheat}>启用必胜模式</button>{settings.sandboxWinAll && <button type="button" className="button button--muted" onClick={disableCheat}>关闭必胜模式</button>}</div>{settings.sandboxWinAll && <p className="sandbox-active" role="status">结算必胜已启用：每手底池强制归玩家。</p>}{cheatMessage && <p className="sandbox-message" role="status">{cheatMessage}</p>}<button type="button" className="button button--muted" onClick={onSandboxCredit} disabled={!onSandboxCredit}>立刻增加 3,000,000 资金</button></section><section className="backup-panel" aria-labelledby="backup-heading"><h3 id="backup-heading">数据备份</h3><p className="starting-hand-note">导出为本地 JSON；导入会替换当前生涯存档，请先导出当前备份。</p><div className="backup-actions"><button type="button" className="button button--secondary" onClick={() => void exportBackup()}>导出备份</button><button type="button" className="button button--muted" onClick={() => fileRef.current?.click()}>导入备份</button><input ref={fileRef} type="file" accept="application/json" hidden onChange={(event) => void readBackup(event.target.files?.[0])} /></div>{pendingImport && <div className="backup-confirm" role="alertdialog" aria-label="确认导入备份"><p>将用备份「{pendingImport.nickname}」覆盖当前生涯，是否继续？</p><div><button type="button" className="button button--primary" onClick={() => void importBackup()}>确认导入</button><button type="button" className="button button--muted" onClick={() => setPendingImport(null)}>取消</button></div></div>}{backupMessage && <p className="backup-message" role="status">{backupMessage}</p>}</section></section>;
}
