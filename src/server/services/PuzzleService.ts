import { context, reddit } from '@devvit/web/server';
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
import { visibleStreak } from '../../shared/streak';
import type {
  GameCurrentResponse,
  StoredDailyPuzzle,
  StoredRun,
} from '../../shared/gameApi';
import type { Board } from '../../shared/types';
import { gameRepository } from '../repositories/GameRepository';
import {
  dailyFromPost,
  ensureTodayOnPost,
  publishDueLevel,
} from './levelQueue';

function cloneBoard(board: Board): Board {
  return {
    ...board,
    tiles: board.tiles.map((tile) => ({ ...tile })),
  };
}

function isLiveDaily(daily: StoredDailyPuzzle, dayKey: string): boolean {
  return (
    daily.dayKey === dayKey &&
    Boolean(daily.startBoard?.tiles?.length) &&
    !daily.archivedAt
  );
}

async function linkPostToPuzzle(
  postId: string | undefined,
  puzzleId: string
): Promise<void> {
  if (!postId) {
    return;
  }
  await gameRepository.linkPost(postId, puzzleId);
}

async function previousTitle(): Promise<string | undefined> {
  const previousId = await gameRepository.getPreviousPuzzleId();
  if (!previousId) {
    return undefined;
  }
  const previous = await gameRepository.getDaily(previousId);
  return previous?.title;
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
  const today = dayKeyFromDate();
  const postId = context.postId ?? undefined;

  if (postId) {
    const owned = await dailyFromPost(postId);
    if (owned && isLiveDaily(owned, today)) {
      return owned;
    }
  }

  const currentId = await gameRepository.getCurrentPuzzleId();
  if (currentId) {
    const current = await gameRepository.getDaily(currentId);
    if (current && isLiveDaily(current, today)) {
      await linkPostToPuzzle(postId, current.puzzleId);
      return current;
    }
  }

  const postedId = await gameRepository.postedPostId(today);
  if (postedId) {
    let daily = await gameRepository.getDaily(`post-${postedId}`);
    if (!daily?.startBoard?.tiles?.length) {
      daily = await dailyFromPost(postedId);
    }
    if (daily?.startBoard?.tiles?.length) {
      await linkPostToPuzzle(postId, daily.puzzleId);
      return daily;
    }
    // Marker without a board — free the day so we can attach a puzzle.
    await gameRepository.clearPostedDay(today);
  }

  // Bind today's board to this post (playtest) without submitting a new one.
  if (postId) {
    const adopted = await ensureTodayOnPost(postId);
    if (adopted) {
      return adopted;
    }
  }

  // Last resort: create today's Reddit post once (scheduler/mod path).
  const published = await publishDueLevel();
  if (published) {
    const daily = await gameRepository.getDaily(`post-${published.postId}`);
    if (daily) {
      await linkPostToPuzzle(postId, daily.puzzleId);
      return daily;
    }
  }

  if (postId) {
    const owned = await dailyFromPost(postId);
    if (owned) {
      return owned;
    }
  }

  throw new DailyNotReadyError();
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
    currentStreak: visibleStreak(userStats, today),
    longestStreak: userStats?.longestStreak ?? 0,
    ...(userStats?.bestTitle ? { personalBestTitle: userStats.bestTitle } : {}),
    ...(priorTitle ? { previousTitle: priorTitle } : {}),
    ...(playerRun?.solvedAt ? { solvedAt: playerRun.solvedAt } : {}),
  };
}
