import { initializeTournamentCareer, TOURNAMENT_HISTORY_LIMIT } from '../career/tournamentStatistics';
import { HAND_HISTORY_LIMIT } from '../career/handHistory';
import type { CareerState } from '../career/careerState';
import { migrateHandSnapshot, migrateSave } from './migrations';
import { deleteDatabase, readRecord, writeRecords, type StoreName } from './database';
import { CURRENT_SAVE_VERSION, type HandSnapshot, type LoadResult, type VersionedSave } from '../types/persistence';
import type { SettingsState } from '../store/settingsStore';
import { createHandStatsFact, mergeHandStatsFactBatch } from '../career/handStats';

function clone<T>(value: T): T {
  return structuredClone(value);
}

function historyTrimmed(career: CareerState): CareerState {
  return { ...career, handHistory: career.handHistory.slice(0, HAND_HISTORY_LIMIT), tournamentHistory: career.tournamentHistory.slice(0, TOURNAMENT_HISTORY_LIMIT) };
}

function careerRecord(career: CareerState): VersionedSave {
  const persisted = clone(historyTrimmed(career));
  // Long-term hand facts live in their own store so they are not truncated or
  // duplicated inside the compact career record.
  delete persisted.handStats;
  return { saveVersion: CURRENT_SAVE_VERSION, career: persisted };
}

function handStatsRecord(career: CareerState): { careerId: string; entries: NonNullable<CareerState['handStats']> } {
  return { careerId: career.careerId ?? career.createdAt, entries: clone(career.handStats ?? []) };
}

async function rotateAndWrite(storeName: StoreName, value: unknown): Promise<void> {
  const current = await readRecord(storeName, 'current');
  const records = [{ storeName, key: 'current', value }];
  if (current !== undefined) records.unshift({ storeName, key: 'backup', value: current });
  await writeRecords(records);
}

export async function saveCareer(career: CareerState): Promise<void> {
  const record = careerRecord(career);
  const currentHistory = { entries: record.career.handHistory.slice(0, HAND_HISTORY_LIMIT) };
  const previousCareer = await readRecord('career', 'current');
  const previousHistory = await readRecord('handHistory', 'current');
  const previousHandStats = await readRecord('handStats', 'current');
  const records: { storeName: StoreName; key: string; value: unknown }[] = [
    { storeName: 'career', key: 'current', value: record },
    { storeName: 'handHistory', key: 'current', value: currentHistory },
    { storeName: 'handStats', key: 'current', value: handStatsRecord(career) },
  ];
  if (previousCareer !== undefined) records.push({ storeName: 'career', key: 'backup', value: previousCareer });
  if (previousHistory !== undefined) records.push({ storeName: 'handHistory', key: 'backup', value: previousHistory });
  if (previousHandStats !== undefined) records.push({ storeName: 'handStats', key: 'backup', value: previousHandStats });
  await writeRecords(records);
}

function parseCareerRecord(raw: unknown): CareerState {
  return migrateSave(raw).career;
}

function historyFromRecord(raw: unknown): CareerState['handHistory'] | null {
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as { entries?: unknown }).entries)) return null;
  return clone((raw as { entries: CareerState['handHistory'] }).entries);
}

function handStatsFromRecord(raw: unknown, careerId: string): NonNullable<CareerState['handStats']> | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as { careerId?: unknown; entries?: unknown };
  if (record.careerId !== careerId || !Array.isArray(record.entries)) return null;
  return clone(record.entries) as NonNullable<CareerState['handStats']>;
}

function ensureHandStatsFromHistory(career: CareerState): void {
  if ((career.handStats ?? []).length > 0 || career.handHistory.length === 0) return;
  const derived = career.handHistory.flatMap((summary) => {
    const fact = createHandStatsFact(summary, career.careerId ?? career.createdAt);
    return fact ? [fact] : [];
  });
  career.handStats = mergeHandStatsFactBatch([], derived);
}

/** Repair only metrics proved by retained public records; preserve older facts. */
function repairHandStats(career: CareerState): boolean {
  if (career.handStatsVersion === 1) return false;
  const facts = new Map((career.handStats ?? []).map(fact => [fact.factKey, { ...fact }]));
  for (const summary of career.handHistory) {
    const derived = createHandStatsFact(summary, career.careerId ?? career.createdAt);
    if (!derived) continue;
    const fact = facts.get(derived.factKey);
    if (!fact) { facts.set(derived.factKey, derived); continue; }
    if (summary.pfr !== undefined) { fact.pfr = derived.pfr; fact.pfrKnown = true; }
    if (summary.foldPreflop !== undefined) { fact.foldPreflop = derived.foldPreflop; fact.foldPreflopKnown = true; }
    if (summary.threeBetOpportunity !== undefined) { fact.threeBetOpportunity = derived.threeBetOpportunity; fact.threeBetKnown = true; }
    if (summary.threeBet !== undefined) fact.threeBet = derived.threeBet;
    if (summary.fourBetOpportunity !== undefined) { fact.fourBetOpportunity = derived.fourBetOpportunity; fact.fourBetKnown = true; }
    if (summary.fourBet !== undefined) fact.fourBet = derived.fourBet;
  }
  career.handStats = [...facts.values()];
  career.handStatsVersion = 1;
  return true;
}

export async function loadCareer(): Promise<LoadResult> {
  const current = await readRecord('career', 'current');
  const backup = await readRecord('career', 'backup');
  if (current === undefined && backup === undefined) return { status: 'empty', career: null, restoredFromBackup: false };
  let career: CareerState;
  let restoredFromBackup = false;
  try {
    career = parseCareerRecord(current);
    const history = historyFromRecord(await readRecord('handHistory', 'current'));
    if (history) career.handHistory = history;
    const facts = handStatsFromRecord(await readRecord('handStats', 'current'), career.careerId ?? career.createdAt);
    if (facts && (facts.length > 0 || career.handHistory.length === 0)) career.handStats = facts;
    ensureHandStatsFromHistory(career);
  } catch (currentError) {
    try {
      career = parseCareerRecord(backup);
      const history = historyFromRecord(await readRecord('handHistory', 'backup'));
      if (history) career.handHistory = history;
      const facts = handStatsFromRecord(await readRecord('handStats', 'backup'), career.careerId ?? career.createdAt);
      if (facts && (facts.length > 0 || career.handHistory.length === 0)) career.handStats = facts;
      ensureHandStatsFromHistory(career);
      restoredFromBackup = true;
    } catch (backupError) {
      return { status: 'corrupt', career: null, restoredFromBackup: false, error: `存档无法恢复: ${String((backupError as Error)?.message ?? currentError)}` };
    }
  }
  const metricsRepaired = repairHandStats(career);
  const initialized = initializeTournamentCareer(career);
  const loadedCareer = historyTrimmed(initialized);
  let migrationError: string | undefined;
  if (initialized !== career || metricsRepaired) {
    // Save the migration marker and counters together. Preserve the valid backup
    // rather than rotating a possibly corrupt current record into its place.
    try {
      await writeRecords([
        { storeName: 'career', key: 'current', value: careerRecord(loadedCareer) },
        { storeName: 'handHistory', key: 'current', value: { entries: loadedCareer.handHistory } },
        { storeName: 'handStats', key: 'current', value: handStatsRecord(loadedCareer) },
      ]);
    } catch {
      // Keep the readable save available; a later normal save will include the
      // marker, or reload will retry from the unchanged legacy data.
      migrationError = '锦标赛统计更新暂未保存，请检查浏览器存储空间；原生涯仍可继续。';
    }
  }
  return { status: restoredFromBackup ? 'recovered' : 'loaded', career: loadedCareer, restoredFromBackup, ...(migrationError ? { error: migrationError } : {}) };
}

export async function saveHandSnapshot(snapshot: HandSnapshot): Promise<void> {
  if (snapshot.saveVersion !== CURRENT_SAVE_VERSION && snapshot.saveVersion !== 1) throw new Error('Unsupported hand snapshot version');
  await rotateAndWrite('currentHand', migrateHandSnapshot(snapshot));
}

/**
 * Persist the career record and the next hand snapshot in one IndexedDB
 * transaction.  Cash-table transitions update both records together; keeping
 * them in separate queued writes could otherwise leave a pending top-up in the
 * career record after the hand snapshot had already advanced (or vice versa).
 */
export async function saveCareerAndHandSnapshot(career: CareerState, snapshot: HandSnapshot): Promise<void> {
  if (snapshot.saveVersion !== CURRENT_SAVE_VERSION && snapshot.saveVersion !== 1) throw new Error('Unsupported hand snapshot version');
  const migratedSnapshot = migrateHandSnapshot(snapshot);
  const record = careerRecord(career);
  const currentHistory = { entries: record.career.handHistory.slice(0, HAND_HISTORY_LIMIT) };
  const [previousCareer, previousHistory, previousHand, previousHandStats] = await Promise.all([
    readRecord('career', 'current'),
    readRecord('handHistory', 'current'),
    readRecord('currentHand', 'current'),
    readRecord('handStats', 'current'),
  ]);
  const records: { storeName: StoreName; key: string; value: unknown }[] = [
    { storeName: 'career', key: 'current', value: record },
    { storeName: 'handHistory', key: 'current', value: currentHistory },
    { storeName: 'handStats', key: 'current', value: handStatsRecord(career) },
    { storeName: 'currentHand', key: 'current', value: migratedSnapshot },
  ];
  if (previousCareer !== undefined) records.push({ storeName: 'career', key: 'backup', value: previousCareer });
  if (previousHistory !== undefined) records.push({ storeName: 'handHistory', key: 'backup', value: previousHistory });
  if (previousHand !== undefined) records.push({ storeName: 'currentHand', key: 'backup', value: previousHand });
  if (previousHandStats !== undefined) records.push({ storeName: 'handStats', key: 'backup', value: previousHandStats });
  await writeRecords(records);
}

export async function loadHandSnapshot(): Promise<HandSnapshot | null> {
  const current = await readRecord<HandSnapshot>('currentHand', 'current');
  const backup = await readRecord<HandSnapshot>('currentHand', 'backup');
  for (const candidate of [current, backup]) {
    if (candidate && candidate.state && Array.isArray(candidate.state.deck)) {
      try { return clone(migrateHandSnapshot(candidate)); } catch { /* try backup */ }
    }
  }
  return null;
}

/** Cash-out career and removal of resumable hands share one durable boundary. */
export async function saveCareerAndClearHand(career: CareerState): Promise<void> {
  const record = careerRecord(career);
  const records: { storeName: StoreName; key: string; value: unknown }[] = [];
  for (const key of ['current', 'backup']) {
    records.push({ storeName: 'career', key, value: record });
    records.push({ storeName: 'handHistory', key, value: { entries: record.career.handHistory } });
    records.push({ storeName: 'handStats', key, value: handStatsRecord(career) });
  }
  await writeRecords(records, [{storeName:'currentHand',key:'current'},{storeName:'currentHand',key:'backup'}]);
}

export async function clearHandSnapshot(): Promise<void> {
  await writeRecords([], [{ storeName: 'currentHand', key: 'current' }, { storeName: 'currentHand', key: 'backup' }]);
}

export async function saveSettings(settings: SettingsState): Promise<void> {
  const persisted: SettingsState = {
    soundEnabled: settings.soundEnabled,
    animationSpeed: settings.animationSpeed,
    aiSpeed: settings.aiSpeed,
    allInConfirmation: settings.allInConfirmation,
    autoShowWinningHand: settings.autoShowWinningHand,
    shortDeckNotice: settings.shortDeckNotice,
    tableTheme: settings.tableTheme === 'FELT' ? 'FELT' : 'MINIMAL',
    sandboxPerHand: settings.sandboxPerHand === true,
    sandboxWinAll: settings.sandboxWinAll === true,
  };
  await rotateAndWrite('settings', persisted);
}

export async function loadSettings(): Promise<SettingsState | null> {
  const current = await readRecord<SettingsState>('settings', 'current');
  const backup = await readRecord<SettingsState>('settings', 'backup');
  for (const candidate of [current, backup]) {
    if (candidate && typeof candidate.soundEnabled === 'boolean' && typeof candidate.shortDeckNotice === 'boolean') {
      const persisted = clone(candidate) as SettingsState;
      // Older saves predate the table theme; keep the minimal white table by default.
      persisted.tableTheme = persisted.tableTheme === 'FELT' ? 'FELT' : 'MINIMAL';
      persisted.sandboxPerHand = persisted.sandboxPerHand === true;
      persisted.sandboxWinAll = persisted.sandboxWinAll === true;
      return persisted;
    }
  }
  return null;
}

export async function putRawRecord(storeName: StoreName, key: string, value: unknown): Promise<void> {
  await writeRecords([{ storeName, key, value }]);
}

export async function resetStorageForTests(): Promise<void> {
  await deleteDatabase();
}
