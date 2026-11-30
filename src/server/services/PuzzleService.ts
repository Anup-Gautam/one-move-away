import { context, reddit } from '@devvit/web/server';
import { layoutSignature } from '../../shared/board';
import { DAILY_MOVE_BUDGET, MIN_SOLUTION_MOVES } from '../../shared/constants';
import {
  buildTomorrowTease,
  DAILY_TIMEZONE,
  dayKeyFromDate,
  nextDayKey,
  nextResetAt,
} from '../../shared/dayCycle';
import { elapsedMsBetween } from '../../shared/leaderboard';
import type { LeaderboardResponse } from '../../shared/leaderboard';
import { PUZZLES } from '../../shared/puzzles';
import type {
  GameCurrentResponse,
  PuzzleCatalogResponse,
  StoredDailyPuzzle,
  StoredRun,
} from '../../shared/gameApi';
import type { Board } from '../../shared/types';
import { gameRepository } from '../repositories/GameRepository';
import { dailyFromPost } from './levelQueue';

function cloneBoard(board: Board): Board {
  return {
    ...board,
    tiles: board.tiles.map((tile) => ({ ...tile })),
  };
}

type DailySource = {
  id: string;
  title: string;
  board: Board;
};

async function sourceForNewDaily(
  dayKey: string,
  definitionId?: string
): Promise<DailySource> {
  if (definitionId) {
    const chosen = PUZZLES.find((puzzle) => puzzle.id === definitionId);
    if (!chosen) {
      throw new Error('No puzzle definitions available');
    }
    return { id: chosen.id, title: chosen.title, board: chosen.board };
  }

  const used = await gameRepository.usedLayoutSignatures();
  if (PUZZLES.length > 0) {
    const index =
      Math.abs(
        [...dayKey].reduce((sum, char) => sum + char.charCodeAt(0), 0)
      ) % PUZZLES.length;
    for (let offset = 0; offset < PUZZLES.length; offset += 1) {
      const puzzle = PUZZLES[(index + offset) % PUZZLES.length];
      if (puzzle && !used.has(layoutSignature(puzzle.board))) {
        return { id: puzzle.id, title: puzzle.title, board: puzzle.board };
      }
    }
  }

  throw new Error('No puzzle definitions available');
}

/** Replace a saved daily when its published layout has changed, and drop the caller's old run. */
async function syncDailyToPublished(
  daily: StoredDailyPuzzle
): Promise<StoredDailyPuzzle> {
  const published = PUZZLES.find((puzzle) => puzzle.id === daily.definitionId);
  if (!published) {
    return daily;
  }

  const layoutMatches =
    layoutSignature(published.board) === layoutSignature(daily.startBoard);
  if (layoutMatches) {
    if (daily.title === published.title) {
      return daily;
    }
    const renamed = { ...daily, title: published.title };
    await gameRepository.saveDaily(renamed);
    return renamed;
  }

  const updated: StoredDailyPuzzle = {
    ...daily,
    title: published.title,
    startBoard: cloneBoard(published.board),
  };
  await gameRepository.saveDaily(updated);
  const userId = context.userId;
  if (userId) {
    await gameRepository.deleteRun(updated.puzzleId, userId);
  }
  return updated;
}

async function previousTitle(): Promise<string | undefined> {
  const previousId = await gameRepository.getPreviousPuzzleId();
  if (!previousId) {
    return undefined;
  }
  const previous = await gameRepository.getDaily(previousId);
  return previous?.title;
}

export async function ensureDailyGame(options?: {
  definitionId?: string;
  postId?: string;
  /** Injected clock for tests / forced rollover checks. */
  now?: Date;
}): Promise<StoredDailyPuzzle> {
  const now = options?.now ?? new Date();
  const dayKey = dayKeyFromDate(now);

  const existingId = await gameRepository.getCurrentPuzzleId();
  if (existingId) {
    const existing = await gameRepository.getDaily(existingId);
    if (
      existing &&
      existing.dayKey === dayKey &&
      existing.startBoard?.tiles?.length &&
      !existing.archivedAt
    ) {
      if (options?.postId) {
        await gameRepository.linkPost(options.postId, existing.puzzleId);
        if (!existing.postId) {
          const linked = { ...existing, postId: options.postId };
          await gameRepository.saveDaily(linked);
          return syncDailyToPublished(linked);
        }
      }
      return syncDailyToPublished(existing);
    }

    // Stale current pointer (yesterday or corrupt) → archive then replace.
    if (existing && !existing.archivedAt && existing.dayKey !== dayKey) {
      await gameRepository.archiveDaily(existing);
    }
  }

  const definition = await sourceForNewDaily(dayKey, options?.definitionId);

  // Idempotent create if today's puzzle row already exists (e.g. race).
  const puzzleId = `${definition.id}-${dayKey}`;
  const alreadyToday = await gameRepository.getDaily(puzzleId);
  if (
    alreadyToday &&
    alreadyToday.dayKey === dayKey &&
    alreadyToday.startBoard?.tiles?.length &&
    !alreadyToday.archivedAt
  ) {
    await gameRepository.setCurrentPuzzleId(alreadyToday.puzzleId);
    if (options?.postId) {
      await gameRepository.linkPost(options.postId, alreadyToday.puzzleId);
    }
    return syncDailyToPublished(alreadyToday);
  }

  const createdAt = now.toISOString();
  const daily: StoredDailyPuzzle = {
    puzzleId,
    definitionId: definition.id,
    title: definition.title,
    dayKey,
    startBoard: cloneBoard(definition.board),
    createdAt,
    solveCount: 0,
    ...(options?.postId ? { postId: options.postId } : {}),
  };

  await gameRepository.saveDaily(daily);
  await gameRepository.markLayoutUsed(
    layoutSignature(definition.board),
    daily.puzzleId
  );
  await gameRepository.setCurrentPuzzleId(daily.puzzleId);
  if (options?.postId) {
    await gameRepository.linkPost(options.postId, daily.puzzleId);
  }

  return daily;
}

export async function ensurePlayerRun(
  daily: StoredDailyPuzzle,
  userId: string,
  options?: { now?: Date }
): Promise<StoredRun> {
  const now = options?.now ?? new Date();
  const today = dayKeyFromDate(now);
  const existing = await gameRepository.getRun(daily.puzzleId, userId);

  if (existing) {
    // Archived / previous-day machine: seal unfinished runs.
    if (daily.dayKey !== today || daily.archivedAt) {
      return gameRepository.expireActiveRunIfNeeded(existing);
    }
    return existing;
  }

  // Never start a fresh run on an archived daily.
  if (daily.dayKey !== today || daily.archivedAt) {
    const sealed: StoredRun = {
      puzzleId: daily.puzzleId,
      userId,
      version: 1,
      board: cloneBoard(daily.startBoard),
      status: 'expired',
      movesUsed: 0,
      createdAt: now.toISOString(),
      recentMoves: [],
    };
    await gameRepository.saveRun(sealed);
    return sealed;
  }

  const run: StoredRun = {
    puzzleId: daily.puzzleId,
    userId,
    version: 1,
    board: cloneBoard(daily.startBoard),
    status: 'active',
    movesUsed: 0,
    createdAt: now.toISOString(),
    recentMoves: [],
  };

  await gameRepository.saveRun(run);
  return run;
}

/**
 * Always resolve to the live UTC daily. Old post links are retargeted.
 */
export async function recordTodayLeaderboard(options: {
  puzzleId: string;
  userId: string;
  moves: number;
  startedAt: string;
  solvedAt: string;
}): Promise<void> {
  let username = 'Player';
  try {
    username = (await reddit.getCurrentUsername()) || 'Player';
  } catch (error) {
    console.error('Username lookup failed', error);
  }
  await gameRepository.recordLeaderboardEntry({
    puzzleId: options.puzzleId,
    userId: options.userId,
    username,
    moves: options.moves,
    elapsedMs: elapsedMsBetween(options.startedAt, options.solvedAt),
  });
}

export async function getTodayLeaderboard(): Promise<LeaderboardResponse> {
  const daily = await resolveGameForRequest();
  const entries = await gameRepository.listLeaderboard(
    daily.puzzleId,
    context.userId ?? null
  );
  return {
    dayKey: daily.dayKey,
    title: daily.title,
    entries: entries.map((entry) => ({
      rank: entry.rank,
      username: entry.username,
      moves: entry.moves,
      elapsedMs: entry.elapsedMs,
      isYou: entry.isYou,
    })),
  };
}

export class DailyNotReadyError extends Error {
  constructor() {
    super("Today's puzzle isn't up yet.");
    this.name = 'DailyNotReadyError';
  }
}

export async function resolveGameForRequest(): Promise<StoredDailyPuzzle> {
  const postId = context.postId ?? undefined;
  if (postId) {
    const owned = await dailyFromPost(postId);
    if (owned) {
      return owned;
    }
  }

  const today = dayKeyFromDate();
  const currentId = await gameRepository.getCurrentPuzzleId();
  if (currentId) {
    const current = await gameRepository.getDaily(currentId);
    if (
      current &&
      current.dayKey === today &&
      current.startBoard?.tiles?.length &&
      !current.archivedAt
    ) {
      if (postId) {
        await gameRepository.linkPost(postId, current.puzzleId);
      }
      return current;
    }
  }

  const postedId = await gameRepository.postedPostId(today);
  if (postedId) {
    const daily = await gameRepository.getDaily(`post-${postedId}`);
    if (daily) {
      if (postId) {
        await gameRepository.linkPost(postId, daily.puzzleId);
      }
      return daily;
    }
  }

  throw new DailyNotReadyError();
}

/** Playtest catalog of every published machine. */
export async function listPuzzleCatalog(): Promise<PuzzleCatalogResponse> {
  const currentId = await gameRepository.getCurrentPuzzleId();
  const current = currentId ? await gameRepository.getDaily(currentId) : null;

  return {
    currentDefinitionId: current?.definitionId ?? null,
    puzzles: PUZZLES.map((puzzle) => ({
      id: puzzle.id,
      title: puzzle.title,
      difficulty: puzzle.difficulty,
      minSolutionMoves: puzzle.minSolutionMoves,
      optimalRoutes: puzzle.optimalRoutes,
    })),
  };
}

/**
 * Force-select a definition for playtesting. Creates a fresh today-scoped
 * playtest machine and resets the caller's run so they can try every level.
 */
export async function selectPuzzleForPlaytest(
  definitionId: string
): Promise<StoredDailyPuzzle> {
  const definition = PUZZLES.find((puzzle) => puzzle.id === definitionId);
  if (!definition) {
    throw new Error(`Unknown puzzle ${definitionId}`);
  }

  const now = new Date();
  const dayKey = dayKeyFromDate(now);
  const postId = context.postId ?? undefined;
  const puzzleId = `${definition.id}-${dayKey}-playtest`;

  let daily = await gameRepository.getDaily(puzzleId);
  if (!daily) {
    daily = {
      puzzleId,
      definitionId: definition.id,
      title: definition.title,
      dayKey,
      startBoard: cloneBoard(definition.board),
      createdAt: now.toISOString(),
      solveCount: 0,
      ...(postId ? { postId } : {}),
    };
    await gameRepository.saveDaily(daily);
  }
  daily = await syncDailyToPublished(daily);

  await gameRepository.setCurrentPuzzleId(daily.puzzleId);
  if (postId) {
    await gameRepository.linkPost(postId, daily.puzzleId);
  }

  const userId = context.userId;
  if (userId) {
    await gameRepository.deleteRun(daily.puzzleId, userId);
  }

  return daily;
}

export async function toGameSnapshot(
  daily: StoredDailyPuzzle,
  run?: StoredRun | null,
  options?: { now?: Date }
): Promise<GameCurrentResponse> {
  const now = options?.now ?? new Date();
  const today = dayKeyFromDate(now);
  const userId = context.userId;
  const playerRun =
    run ??
    (userId ? await ensurePlayerRun(daily, userId, { now }) : null);

  const movesUsed = playerRun?.movesUsed ?? 0;
  const isToday = daily.dayKey === today && !daily.archivedAt;
  const movesRemaining =
    isToday && playerRun
      ? gameRepository.movesRemaining(movesUsed)
      : 0;

  const definition = PUZZLES.find((puzzle) => puzzle.id === daily.definitionId);
  const resetAt = nextResetAt(now).toISOString();
  const upcomingDay = nextDayKey(today);
  const priorTitle = await previousTitle();
  const userStats = userId
    ? await gameRepository.getUserStats(userId)
    : null;

  return {
    puzzleId: daily.puzzleId,
    definitionId: daily.definitionId,
    title: daily.title,
    dayKey: daily.dayKey,
    version: playerRun?.version ?? 1,
    board: playerRun ? cloneBoard(playerRun.board) : cloneBoard(daily.startBoard),
    status: playerRun?.status ?? (isToday ? 'active' : 'expired'),
    movesRemaining,
    movesUsed,
    moveBudget: DAILY_MOVE_BUDGET,
    totalMoves: movesUsed,
    solveCount: daily.solveCount,
    minSolutionMoves: definition?.minSolutionMoves ?? MIN_SOLUTION_MOVES,
    postId: daily.postId ?? context.postId ?? null,
    serverTime: now.toISOString(),
    recentActivity: playerRun?.recentMoves ?? [],
    isToday,
    timezone: DAILY_TIMEZONE,
    resetAt,
    nextDayKey: upcomingDay,
    tomorrowTease: buildTomorrowTease({
      nextDayKey: upcomingDay,
      resetAt,
      now,
      previousTitle: priorTitle,
    }),
    personalBestMoves: userStats?.bestMoves ?? null,
    totalSolves: userStats?.totalSolves ?? 0,
    ...(userStats?.bestTitle ? { personalBestTitle: userStats.bestTitle } : {}),
    ...(priorTitle ? { previousTitle: priorTitle } : {}),
    ...(playerRun?.solvedAt ? { solvedAt: playerRun.solvedAt } : {}),
  };
}
