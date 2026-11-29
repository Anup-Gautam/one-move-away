/** One move-bucket is wider than a full UTC day in milliseconds. */
export const LEADERBOARD_MOVE_SPAN = 100_000_000;

export type LeaderboardEntry = {
  rank: number;
  username: string;
  moves: number;
  elapsedMs: number;
  isYou: boolean;
};

export type LeaderboardResponse = {
  dayKey: string;
  title: string;
  entries: LeaderboardEntry[];
};

export function leaderboardScore(moves: number, elapsedMs: number): number {
  const time = Math.max(
    0,
    Math.min(Math.floor(elapsedMs), LEADERBOARD_MOVE_SPAN - 1)
  );
  return Math.max(0, Math.floor(moves)) * LEADERBOARD_MOVE_SPAN + time;
}

export function decodeLeaderboardScore(score: number): {
  moves: number;
  elapsedMs: number;
} {
  const safe = Math.max(0, Math.floor(score));
  return {
    moves: Math.floor(safe / LEADERBOARD_MOVE_SPAN),
    elapsedMs: safe % LEADERBOARD_MOVE_SPAN,
  };
}

export function elapsedMsBetween(startedAt: string, solvedAt: string): number {
  const elapsed = Date.parse(solvedAt) - Date.parse(startedAt);
  if (!Number.isFinite(elapsed)) {
    return 0;
  }
  return Math.max(0, elapsed);
}
