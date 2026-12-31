import { create } from 'zustand';
import { applyBankruptcyProtection, buyIn, createCareer, enterTournamentForCareer, leaveTable, recordHand, recordTournamentFinish, syncActiveTableStack } from '../career/careerService';
import { applyPendingCashBuyIn, cancelPendingCashBuyIn, requestCashBuyIn } from '../career/cashBuyInService';
import type { MatchSession } from '../match/matchTypes';
import type { CareerState } from '../career/careerState';
import type { HandSummary } from '../career/handHistory';
import type { TableLevelId } from '../career/tableLevels';
import type { GameMode } from '../game/rules';
import type { TournamentState } from '../tournament/types';
import { loadCareer, saveCareer } from '../storage/saveSystem';

let careerPersistenceQueue: Promise<void> = Promise.resolve();

function queueCareerSave(career: CareerState): void {
  careerPersistenceQueue = careerPersistenceQueue.then(() => saveCareer(career), () => saveCareer(career)).catch(() => undefined);
}

/** Flush career writes before a cross-store atomic cash transition. */
export async function flushCareerPersistenceQueue(): Promise<void> {
  await careerPersistenceQueue;
}

export type CareerStore = {
  career: CareerState | null;
  setCareer: (career: CareerState | null) => void;
  createNewCareer: (nickname: string) => CareerState;
  buyIn: (level: TableLevelId) => ReturnType<typeof buyIn>;
  leaveTable: (tableStack: number) => CareerState;
  recordHand: (summary: HandSummary, sandboxPerHand?: boolean) => CareerState;
  applyBankruptcy: () => CareerState;
  requestCashBuyIn: (session: MatchSession, targetStack: number) => ReturnType<typeof requestCashBuyIn>;
  applyPendingCashBuyIn: (pending: Parameters<typeof applyPendingCashBuyIn>[1], settledStack: number) => ReturnType<typeof applyPendingCashBuyIn>;
  cancelPendingCashBuyIn: (transactionId: string) => CareerState;
  syncActiveTableStack: (stack: number) => CareerState;
  /** Local sandbox cheat: credit career funds without touching hand statistics. */
  grantSandboxFunds: (amount: number) => CareerState;
  enterTournament: (mode: GameMode, level: TableLevelId, tournamentId?: string) => TournamentState;
  recordTournamentFinish: (state: TournamentState) => CareerState;
  save: () => Promise<void>;
  load: () => Promise<Awaited<ReturnType<typeof loadCareer>>>;
};

export const useCareerStore = create<CareerStore>((set, get) => ({
  career: null,
  setCareer: (career) => set({ career }),
  createNewCareer: (nickname) => {
    const career = createCareer(nickname);
    set({ career });
    queueCareerSave(career);
    return career;
  },
  buyIn: (level) => {
    const career = get().career;
    if (!career) throw new Error('Career has not been created');
    const result = buyIn(career, level);
    set({ career: result.career });
    queueCareerSave(result.career);
    return result;
  },
  leaveTable: (tableStack) => {
    const career = get().career;
    if (!career) throw new Error('Career has not been created');
    const next = leaveTable(career, tableStack);
    set({ career: next });
    queueCareerSave(next);
    return next;
  },
  recordHand: (summary, sandboxPerHand) => {
    const career = get().career;
    if (!career) throw new Error('Career has not been created');
    const next = recordHand(career, summary, sandboxPerHand);
    set({ career: next });
    queueCareerSave(next);
    return next;
  },
  applyBankruptcy: () => {
    const career = get().career;
    if (!career) throw new Error('Career has not been created');
    const next = applyBankruptcyProtection(career);
    set({ career: next });
    queueCareerSave(next);
    return next;
  },
  requestCashBuyIn: (session, targetStack) => {
    const career = get().career;
    if (!career) throw new Error('Career has not been created');
    const result = requestCashBuyIn(career, session, targetStack);
    set({ career: result.career }); queueCareerSave(result.career); return result;
  },
  applyPendingCashBuyIn: (pending, settledStack) => {
    const career = get().career;
    if (!career) throw new Error('Career has not been created');
    const result = applyPendingCashBuyIn(career, pending, settledStack);
    set({ career: result.career }); queueCareerSave(result.career); return result;
  },
  cancelPendingCashBuyIn: (transactionId) => {
    const career = get().career;
    if (!career) throw new Error('Career has not been created');
    const next = cancelPendingCashBuyIn(career, transactionId);
    set({ career: next }); queueCareerSave(next); return next;
  },
  syncActiveTableStack: (stack) => {
    const career = get().career;
    if (!career) throw new Error('Career has not been created');
    const next = syncActiveTableStack(career, stack);
    set({ career: next }); queueCareerSave(next); return next;
  },
  grantSandboxFunds: (amount) => {
    const career = get().career;
    if (!career) throw new Error('Career has not been created');
    const safeAmount = Number.isSafeInteger(amount) && amount > 0 ? amount : 0;
    const next = {
      ...career,
      currentFunds: career.currentFunds + safeAmount,
      peakFunds: Math.max(career.peakFunds, career.currentFunds + safeAmount),
    };
    set({ career: next }); queueCareerSave(next); return next;
  },
  enterTournament: (mode, level, tournamentId) => {
    const career = get().career;
    if (!career) throw new Error('Career has not been created');
    const result = enterTournamentForCareer(career, mode, level, tournamentId);
    set({ career: result.career }); queueCareerSave(result.career); return result.tournament;
  },
  recordTournamentFinish: (state) => {
    const career = get().career;
    if (!career) throw new Error('Career has not been created');
    const next = recordTournamentFinish(career, state);
    set({ career: next }); queueCareerSave(next); return next;
  },
  save: async () => {
    const career = get().career;
    if (career) {
      careerPersistenceQueue = careerPersistenceQueue.then(() => saveCareer(career), () => saveCareer(career));
      await careerPersistenceQueue;
    }
  },
  load: async () => {
    const result = await loadCareer();
    if (result.career) set({ career: result.career });
    return result;
  },
}));
