export const DIFFICULTY_LEVELS = [1, 2, 3, 4, 5] as const;
export type AIDifficulty = (typeof DIFFICULTY_LEVELS)[number];

export type DifficultyProfile = {
  level: AIDifficulty;
  quality: number;
  looseness: number;
  aggression: number;
  bluffFrequency: number;
  positionWeight: number;
  modelWeight: number;
  valueThreshold: number;
  callThreshold: number;
  foldThreshold: number;
  postflopSimulationBudget: number;
  /** How strongly the level is allowed to exploit observed opponent leaks. */
  exploitWeight: number;
};

const profiles: Readonly<Record<AIDifficulty, DifficultyProfile>> = {
  1: { level: 1, quality: 0.2, looseness: 0.02, aggression: 0.18, bluffFrequency: 0.02, positionWeight: 0.04, modelWeight: 0, valueThreshold: 0.78, callThreshold: 0.45, foldThreshold: 0.24, postflopSimulationBudget: 0, exploitWeight: 0 },
  2: { level: 2, quality: 0.4, looseness: 0.05, aggression: 0.3, bluffFrequency: 0.06, positionWeight: 0.1, modelWeight: 0.04, valueThreshold: 0.72, callThreshold: 0.4, foldThreshold: 0.22, postflopSimulationBudget: 0, exploitWeight: 0 },
  3: { level: 3, quality: 0.6, looseness: 0.08, aggression: 0.42, bluffFrequency: 0.1, positionWeight: 0.16, modelWeight: 0.1, valueThreshold: 0.67, callThreshold: 0.36, foldThreshold: 0.2, postflopSimulationBudget: 12, exploitWeight: 0.35 },
  4: { level: 4, quality: 0.8, looseness: 0.07, aggression: 0.48, bluffFrequency: 0.08, positionWeight: 0.2, modelWeight: 0.18, valueThreshold: 0.64, callThreshold: 0.35, foldThreshold: 0.2, postflopSimulationBudget: 32, exploitWeight: 0.6 },
  5: { level: 5, quality: 1, looseness: 0.06, aggression: 0.5, bluffFrequency: 0.05, positionWeight: 0.24, modelWeight: 0.24, valueThreshold: 0.62, callThreshold: 0.35, foldThreshold: 0.22, postflopSimulationBudget: 48, exploitWeight: 0.9 },
};

export function getDifficultyProfile(level: AIDifficulty): DifficultyProfile {
  return { ...profiles[level] };
}
