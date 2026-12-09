import { useRef, useState } from 'react';
import { useSettingsStore } from '../../store/settingsStore';
import { loadCareer, saveCareer } from '../../storage/saveSystem';
import type { CareerState } from '../../career/careerState';

export function SettingsPage() {
  const settings = useSettingsStore();
  const update = (patch: Parameters<typeof settings.updateSettings>[0]) => { settings.updateSettings(patch); void settings.save(); };
  const fileRef = useRef<HTMLInputElement>(null);
  const [pendingImport, setPendingImport] = useState<CareerState | null>(null);
  const [backupMessage, setBackupMessage] = useState('');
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
  return <section className="page"><p className="eyebrow">设置</p><h2>游戏设置</h2><div className="settings-list"><label>音效 <input type="checkbox" checked={settings.soundEnabled} onChange={(event) => update({ soundEnabled: event.target.checked })} /></label><label>动画速度 <select value={settings.animationSpeed} onChange={(event) => update({ animationSpeed: event.target.value as typeof settings.animationSpeed })}><option value="NORMAL">正常</option><option value="FAST">快速</option><option value="INSTANT">极快</option></select></label><label>AI 速度 <select value={settings.aiSpeed} onChange={(event) => update({ aiSpeed: event.target.value as typeof settings.aiSpeed })}><option value="NORMAL">正常</option><option value="2X">2X</option><option value="INSTANT">极速</option></select></label><label>All-in 二次确认 <input type="checkbox" checked={settings.allInConfirmation} onChange={(event) => update({ allInConfirmation: event.target.checked })} /></label><label>自动显示获胜牌 <input type="checkbox" checked={settings.autoShowWinningHand} onChange={(event) => update({ autoShowWinningHand: event.target.checked })} /></label><label>短牌规则提示 <input type="checkbox" checked={settings.shortDeckNotice} onChange={(event) => update({ shortDeckNotice: event.target.checked })} /></label></div><section className="backup-panel" aria-labelledby="backup-heading"><h3 id="backup-heading">数据备份</h3><p className="starting-hand-note">导出为本地 JSON；导入会替换当前生涯存档，请先导出当前备份。</p><div className="backup-actions"><button type="button" className="button button--secondary" onClick={() => void exportBackup()}>导出备份</button><button type="button" className="button button--muted" onClick={() => fileRef.current?.click()}>导入备份</button><input ref={fileRef} type="file" accept="application/json" hidden onChange={(event) => void readBackup(event.target.files?.[0])} /></div>{pendingImport && <div className="backup-confirm" role="alertdialog" aria-label="确认导入备份"><p>将用备份「{pendingImport.nickname}」覆盖当前生涯，是否继续？</p><div><button type="button" className="button button--primary" onClick={() => void importBackup()}>确认导入</button><button type="button" className="button button--muted" onClick={() => setPendingImport(null)}>取消</button></div></div>}{backupMessage && <p className="backup-message" role="status">{backupMessage}</p>}</section></section>;
}
