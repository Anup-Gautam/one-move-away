import type { MoveAction, PuzzleStatus } from './types.ts';

/** Personal move history for the current daily run. */
export type ActivityItem = {
  moveId: string;
  version: number;
  tileId: string;
  actionType: MoveAction['type'];
  status: PuzzleStatus;
  at: string;
};

/** Broadcast when someone solves today's shared puzzle. */
export type StatsUpdatedEvent = {
  type: 'STATS_UPDATED';
  puzzleId: string;
  solveCount: number;
  at: string;
};

/** @deprecated Prefer StatsUpdatedEvent for solo daily. */
export type BoardUpdatedEvent = {
  type: 'BOARD_UPDATED';
  puzzleId: string;
  version: number;
  moveId: string;
  tileId: string;
  actionType: MoveAction['type'];
  status: PuzzleStatus;
};

/**
 * Realtime channels may only contain letters, numbers, and underscores.
 * @see connectRealtime validation in @devvit/realtime
 */
export function channelForPuzzle(puzzleId: string): string {
  const safe = puzzleId.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 48);
  return `oma_daily_${safe}`;
}
