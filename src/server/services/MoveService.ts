import { context, realtime, redis } from '@devvit/web/server';
import { applyMove } from '../../shared/actions';
import { traceBeam } from '../../shared/beamEngine';
import { DAILY_MOVE_BUDGET } from '../../shared/constants';
import { dayKeyFromDate } from '../../shared/dayCycle';
import { channelForPuzzle } from '../../shared/events';
import type { ActivityItem, StatsUpdatedEvent } from '../../shared/events';
import type {
  GameErrorCode,
  MoveRequestBody,
  MoveSuccessResponse,
  StoredDailyPuzzle,
  StoredRun,
} from '../../shared/gameApi';
import type { MoveAction } from '../../shared/types';
import {
  dailyKey,
  gameRepository,
  requestField,
  requestsKey,
  runKey,
} from '../repositories/GameRepository';
import { nextStreakState, visibleStreak } from '../../shared/streak';
import { recordTodayLeaderboard } from './PuzzleService';

export type MoveHttpStatus = 400 | 401 | 403 | 404 | 409 | 503;

export class MoveError extends Error {
  readonly code: GameErrorCode;
  readonly httpStatus: MoveHttpStatus;

  constructor(code: GameErrorCode, message: string, httpStatus: MoveHttpStatus) {
    super(message);
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

const REQUEST_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const MAX_TX_ATTEMPTS = 5;

function isMoveAction(value: unknown): value is MoveAction {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const action = value as MoveAction;
  if (action.type === 'ROTATE_MIRROR' || action.type === 'ROTATE_SOURCE') {
    return typeof action.tileId === 'string' && action.tileId.length > 0;
  }
  return false;
}

export function parseMoveRequest(body: unknown): MoveRequestBody {
  if (!body || typeof body !== 'object') {
    throw new MoveError('MALFORMED_REQUEST', 'Move body is required', 400);
  }

  const candidate = body as Partial<MoveRequestBody>;
  if (
    typeof candidate.requestId !== 'string' ||
    !REQUEST_ID_PATTERN.test(candidate.requestId)
  ) {
    throw new MoveError(
      'MALFORMED_REQUEST',
      'requestId must be a UUID',
      400
    );
  }

  if (
    typeof candidate.expectedVersion !== 'number' ||
    !Number.isInteger(candidate.expectedVersion) ||
    candidate.expectedVersion < 1
  ) {
    throw new MoveError(
      'MALFORMED_REQUEST',
      'expectedVersion must be a positive integer',
      400
    );
  }

  if (!isMoveAction(candidate.action)) {
    throw new MoveError('MALFORMED_REQUEST', 'action is invalid', 400);
  }

  return {
    requestId: candidate.requestId,
    expectedVersion: candidate.expectedVersion,
    action: candidate.action,
  };
}

function cloneBoard(board: StoredRun['board']): StoredRun['board'] {
  return {
    width: board.width,
    height: board.height,
    tiles: board.tiles.map((tile) => ({ ...tile })),
  };
}

function cloneRun(run: StoredRun): StoredRun {
  return {
    ...run,
    board: cloneBoard(run.board),
    recentMoves: [...run.recentMoves],
  };
}

function cloneDaily(daily: StoredDailyPuzzle): StoredDailyPuzzle {
  return {
    ...daily,
    startBoard: {
      ...daily.startBoard,
      tiles: daily.startBoard.tiles.map((tile) => ({ ...tile })),
    },
  };
}

export async function submitMove(
  puzzleId: string,
  rawBody: unknown
): Promise<MoveSuccessResponse> {
  const userId = context.userId;
  if (!userId) {
    throw new MoveError('UNAUTHORIZED', 'Sign in to Reddit to move', 401);
  }

  const request = parseMoveRequest(rawBody);

  const cached = await gameRepository.getIdempotentResult(
    puzzleId,
    userId,
    request.requestId
  );
  if (cached) {
    return cached;
  }

  let attempt = 0;
  while (attempt < MAX_TX_ATTEMPTS) {
    attempt += 1;

    const dailyRedisKey = dailyKey(puzzleId);
    const playerRunKey = runKey(puzzleId, userId);
    const requests = requestsKey(puzzleId);

    const txn = await redis.watch(dailyRedisKey, playerRunKey, requests);

    try {
      const daily = await gameRepository.getDaily(puzzleId);
      if (!daily) {
        await txn.discard();
        throw new MoveError('NOT_FOUND', `Puzzle ${puzzleId} not found`, 404);
      }

      const today = dayKeyFromDate();
      if (daily.dayKey !== today || daily.archivedAt) {
        await txn.discard();
        throw new MoveError(
          'PUZZLE_EXPIRED',
          'Yesterday’s puzzle is archived. Refresh for today’s board.',
          409
        );
      }

      let run = await gameRepository.getRun(puzzleId, userId);
      if (!run) {
        run = {
          puzzleId,
          userId,
          version: 1,
          board: cloneBoard(daily.startBoard),
          status: 'active',
          movesUsed: 0,
          createdAt: new Date().toISOString(),
          recentMoves: [],
        };
      }

      if (run.status === 'solved') {
        await txn.discard();
        throw new MoveError(
          'PUZZLE_COMPLETE',
          'You already solved today’s puzzle',
          409
        );
      }

      if (run.status === 'expired') {
        await txn.discard();
        throw new MoveError(
          'PUZZLE_EXPIRED',
          'This puzzle has expired',
          409
        );
      }

      if (run.version !== request.expectedVersion) {
        await txn.discard();
        throw new MoveError(
          'VERSION_CONFLICT',
          `Your run is at version ${run.version}, expected ${request.expectedVersion}`,
          409
        );
      }

      let nextBoard;
      try {
        nextBoard = applyMove(run.board, request.action);
      } catch (error) {
        await txn.discard();
        const message = error instanceof Error ? error.message : 'INVALID_ACTION';
        if (message === 'INVALID_TILE') {
          throw new MoveError('INVALID_TILE', 'Unknown tile', 400);
        }
        throw new MoveError('INVALID_ACTION', 'Illegal action for tile', 400);
      }

      const beam = traceBeam(nextBoard);
      const nextMovesUsed = run.movesUsed + 1;
      const nextRun = cloneRun(run);
      nextRun.board = nextBoard;
      nextRun.version = run.version + 1;
      nextRun.movesUsed = nextMovesUsed;

      const activity: ActivityItem = {
        moveId: request.requestId,
        version: nextRun.version,
        tileId: request.action.tileId,
        actionType: request.action.type,
        status: nextRun.status,
        at: new Date().toISOString(),
      };

      const nextDaily = cloneDaily(daily);
      let justSolved = false;

      if (beam.hitCrystal) {
        nextRun.status = 'solved';
        nextRun.solvedAt = new Date().toISOString();
        activity.status = 'solved';
        nextDaily.solveCount = daily.solveCount + 1;
        justSolved = true;
      }

      nextRun.recentMoves = [activity, ...nextRun.recentMoves].slice(0, 5);

      let personalBestMoves: number | null = null;
      let personalBestTitle: string | undefined;
      let totalSolves = 0;
      let isNewPersonalBest = false;
      let currentStreak = 0;
      let longestStreak = 0;

      // Read prior stats before commit so the response can include them.
      // Actual write happens after a successful exec to avoid watch conflicts
      // on a key we are not watching.
      const priorStats = await gameRepository.getUserStats(userId);
      if (priorStats) {
        personalBestMoves = priorStats.bestMoves;
        personalBestTitle = priorStats.bestTitle;
        totalSolves = priorStats.totalSolves;
        currentStreak = visibleStreak(priorStats, daily.dayKey);
        longestStreak = priorStats.longestStreak;
      }

      if (justSolved) {
        const projectedBest =
          priorStats == null || nextMovesUsed < priorStats.bestMoves
            ? nextMovesUsed
            : priorStats.bestMoves;
        isNewPersonalBest =
          priorStats == null || nextMovesUsed < priorStats.bestMoves;
        personalBestMoves = projectedBest;
        personalBestTitle = isNewPersonalBest ? daily.title : personalBestTitle;
        totalSolves = (priorStats?.totalSolves ?? 0) + 1;
        const streak = nextStreakState(priorStats, daily.dayKey);
        currentStreak = streak.currentStreak;
        longestStreak = streak.longestStreak;
      }

      const response: MoveSuccessResponse = {
        accepted: true,
        puzzleId: nextRun.puzzleId,
        version: nextRun.version,
        movesRemaining: Math.max(0, DAILY_MOVE_BUDGET - nextMovesUsed),
        movesUsed: nextMovesUsed,
        moveBudget: DAILY_MOVE_BUDGET,
        status: nextRun.status,
        totalMoves: nextMovesUsed,
        board: nextRun.board,
        definitionId: daily.definitionId,
        title: daily.title,
        solveCount: nextDaily.solveCount,
        activity,
        personalBestMoves,
        totalSolves,
        isNewPersonalBest,
        currentStreak,
        longestStreak,
        ...(personalBestTitle ? { personalBestTitle } : {}),
        ...(nextRun.solvedAt ? { solvedAt: nextRun.solvedAt } : {}),
      };

      await txn.multi();
      await txn.set(playerRunKey, JSON.stringify(nextRun));
      if (justSolved) {
        await txn.set(dailyRedisKey, JSON.stringify(nextDaily));
      }
      await txn.hSet(requests, {
        [requestField(userId, request.requestId)]: JSON.stringify(response),
      });

      const execResult = await txn.exec();
      if (execResult == null) {
        continue;
      }

      if (justSolved) {
        try {
          await gameRepository.recordSolve({
            userId,
            movesUsed: nextMovesUsed,
            dayKey: daily.dayKey,
            title: daily.title,
          });
        } catch (statsError) {
          console.error('Personal best update failed', statsError);
        }

        try {
          await recordTodayLeaderboard({
            puzzleId: nextRun.puzzleId,
            userId,
            moves: nextMovesUsed,
            startedAt: nextRun.createdAt,
            solvedAt: nextRun.solvedAt ?? new Date().toISOString(),
          });
        } catch (leaderboardError) {
          console.error('Leaderboard update failed', leaderboardError);
        }

        try {
          const event: StatsUpdatedEvent = {
            type: 'STATS_UPDATED',
            puzzleId: nextRun.puzzleId,
            solveCount: nextDaily.solveCount,
            at: new Date().toISOString(),
          };
          await realtime.send(channelForPuzzle(puzzleId), event);
        } catch (publishError) {
          console.error('Realtime stats publish failed', publishError);
        }
      }

      return response;
    } catch (error) {
      if (error instanceof MoveError) {
        throw error;
      }
      try {
        await txn.discard();
      } catch {
        // Transaction may already be closed.
      }
      throw error;
    }
  }

  throw new MoveError(
    'CONFLICT_RETRY',
    'Could not commit move due to a concurrent update. Refresh and try again.',
    409
  );
}
