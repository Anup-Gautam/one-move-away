import type { ActivityItem } from './events.ts';
import type {
  Board,
  GameSnapshot,
  MoveAction,
  PuzzleStatus,
} from './types.ts';

export type { ActivityItem, BoardUpdatedEvent, StatsUpdatedEvent } from './events.ts';
export { channelForPuzzle } from './events.ts';

/** Shared daily puzzle meta (same start board for every player). */
export type StoredDailyPuzzle = {
  puzzleId: string;
  definitionId: string;
  title: string;
  dayKey: string;
  /** Immutable published start board. */
  startBoard: Board;
  createdAt: string;
  postId?: string;
  solveCount: number;
  /** Set when a newer UTC day becomes current. */
  archivedAt?: string;
};

/** Per-user solo attempt for today's puzzle. */
export type StoredRun = {
  puzzleId: string;
  userId: string;
  version: number;
  board: Board;
  status: PuzzleStatus;
  movesUsed: number;
  createdAt: string;
  solvedAt?: string;
  recentMoves: ActivityItem[];
};

/** @deprecated Use StoredDailyPuzzle — alias for gradual migration. */
export type StoredGame = StoredDailyPuzzle & {
  version: number;
  board: Board;
  status: PuzzleStatus;
  totalMoves: number;
  solvedAt?: string;
};

export type GameCurrentResponse = GameSnapshot & {
  definitionId: string;
  title: string;
  minSolutionMoves: number;
  postId: string | null;
  serverTime: string;
  recentActivity: ActivityItem[];
};

/** Catalog entry for the playtest level picker. */
export type PuzzleCatalogItem = {
  id: string;
  title: string;
  difficulty: 'easy' | 'medium' | 'hard';
  minSolutionMoves: number;
  optimalRoutes: number;
};

export type PuzzleCatalogResponse = {
  puzzles: PuzzleCatalogItem[];
  currentDefinitionId: string | null;
};

export type SelectPuzzleRequestBody = {
  definitionId: string;
};

export type MoveRequestBody = {
  requestId: string;
  expectedVersion: number;
  action: MoveAction;
};

export type MoveSuccessResponse = {
  accepted: true;
  puzzleId: string;
  version: number;
  movesRemaining: number;
  movesUsed: number;
  moveBudget: number;
  status: PuzzleStatus;
  totalMoves: number;
  board: Board;
  definitionId: string;
  title: string;
  solveCount: number;
  activity: ActivityItem;
  solvedAt?: string;
  personalBestMoves?: number | null;
  personalBestTitle?: string;
  totalSolves?: number;
  isNewPersonalBest?: boolean;
};

/** Lifetime solo stats for one Reddit account. */
export type StoredUserStats = {
  userId: string;
  totalSolves: number;
  bestMoves: number;
  bestDayKey?: string;
  bestTitle?: string;
  updatedAt: string;
};

export type GameErrorCode =
  | 'GAME_LOAD_FAILED'
  | 'NOT_READY'
  | 'NOT_FOUND'
  | 'UNAUTHORIZED'
  | 'VERSION_CONFLICT'
  | 'NO_MOVES_LEFT'
  | 'INVALID_TILE'
  | 'INVALID_ACTION'
  | 'PUZZLE_COMPLETE'
  | 'PUZZLE_EXPIRED'
  | 'DUPLICATE_REQUEST'
  | 'RATE_LIMITED'
  | 'MALFORMED_REQUEST'
  | 'CONFLICT_RETRY'
  | 'STORAGE_FAILURE';

export type GameErrorResponse = {
  status: 'error';
  code?: GameErrorCode;
  message: string;
};
