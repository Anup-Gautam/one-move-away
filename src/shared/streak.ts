import { previousDayKey } from './dayCycle.ts';

export type StreakState = {
  currentStreak: number;
  longestStreak: number;
  lastSolvedDayKey?: string;
};

/**
 * Next streak after lighting the crystal on `dayKey`.
 * Same-day repeats keep the streak. Yesterday continues it. Any gap restarts at 1.
 */
export function nextStreakState(
  existing: StreakState | null | undefined,
  dayKey: string
): StreakState {
  if (!existing || !existing.lastSolvedDayKey) {
    return {
      currentStreak: 1,
      longestStreak: 1,
      lastSolvedDayKey: dayKey,
    };
  }

  if (existing.lastSolvedDayKey === dayKey) {
    return {
      currentStreak: Math.max(1, existing.currentStreak),
      longestStreak: Math.max(existing.longestStreak, existing.currentStreak, 1),
      lastSolvedDayKey: dayKey,
    };
  }

  const continued = existing.lastSolvedDayKey === previousDayKey(dayKey);
  const currentStreak = continued ? existing.currentStreak + 1 : 1;
  return {
    currentStreak,
    longestStreak: Math.max(existing.longestStreak, currentStreak),
    lastSolvedDayKey: dayKey,
  };
}

/**
 * Streak to show for `today`.
 * Still counts if the last light was today or yesterday. Older gaps show 0.
 */
export function visibleStreak(
  existing: StreakState | null | undefined,
  today: string
): number {
  if (!existing?.lastSolvedDayKey || existing.currentStreak <= 0) {
    return 0;
  }
  if (
    existing.lastSolvedDayKey === today ||
    existing.lastSolvedDayKey === previousDayKey(today)
  ) {
    return existing.currentStreak;
  }
  return 0;
}
