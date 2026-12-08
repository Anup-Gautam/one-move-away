import { Hono } from 'hono';
import type { LeaderboardResponse } from '../../shared/leaderboard';
import type {
  GameErrorResponse,
} from '../../shared/gameApi';
import { gameRepository } from '../repositories/GameRepository';
import { MoveError, submitMove } from '../services/MoveService';
import {
  DailyNotReadyError,
  ensurePlayerRun,
  getTodayLeaderboard,
  resolveGameForRequest,
  toGameSnapshot,
} from '../services/PuzzleService';
import { context } from '@devvit/web/server';

export const gameRoutes = new Hono();

function loadFailure(error: unknown, fallback: string): {
  body: GameErrorResponse;
  status: 503 | 500;
} {
  if (error instanceof DailyNotReadyError) {
    return {
      status: 503,
      body: {
        status: 'error',
        code: 'NOT_READY',
        message: error.message,
      },
    };
  }
  return {
    status: 500,
    body: {
      status: 'error',
      code: 'GAME_LOAD_FAILED',
      message: error instanceof Error ? error.message : fallback,
    },
  };
}

gameRoutes.get('/current', async (c) => {
  try {
    const daily = await resolveGameForRequest();
    const run = context.userId ? await ensurePlayerRun(daily, context.userId) : null;
    const snapshot = await toGameSnapshot(daily, run);
    return c.json(snapshot);
  } catch (error) {
    console.error('GET /api/game/current failed', error);
    const failure = loadFailure(error, 'Failed to load current game');
    return c.json<GameErrorResponse>(failure.body, failure.status);
  }
});

gameRoutes.get('/leaderboard', async (c) => {
  try {
    const board = await getTodayLeaderboard();
    return c.json<LeaderboardResponse>(board);
  } catch (error) {
    console.error('GET /api/game/leaderboard failed', error);
    const failure = loadFailure(error, 'Failed to load leaderboard');
    return c.json<GameErrorResponse>(failure.body, failure.status);
  }
});

gameRoutes.post('/:id/move', async (c) => {
  const puzzleId = c.req.param('id');

  try {
    const body: unknown = await c.req.json();
    const result = await submitMove(puzzleId, body);
    return c.json(result);
  } catch (error) {
    if (error instanceof MoveError) {
      return c.json<GameErrorResponse>(
        {
          status: 'error',
          code: error.code,
          message: error.message,
        },
        error.httpStatus
      );
    }

    console.error(`POST /api/game/${puzzleId}/move failed`, error);
    return c.json<GameErrorResponse>(
      {
        status: 'error',
        code: 'STORAGE_FAILURE',
        message:
          error instanceof Error ? error.message : 'Failed to commit move',
      },
      503
    );
  }
});

gameRoutes.get('/:id', async (c) => {
  try {
    const puzzleId = c.req.param('id');
    const daily = await gameRepository.getDaily(puzzleId);
    if (!daily) {
      return c.json<GameErrorResponse>(
        {
          status: 'error',
          code: 'NOT_FOUND',
          message: `Puzzle ${puzzleId} not found`,
        },
        404
      );
    }

    const run = context.userId ? await ensurePlayerRun(daily, context.userId) : null;
    const snapshot = await toGameSnapshot(daily, run);
    return c.json(snapshot);
  } catch (error) {
    console.error('GET /api/game/:id failed', error);
    return c.json<GameErrorResponse>(
      {
        status: 'error',
        code: 'GAME_LOAD_FAILED',
        message:
          error instanceof Error ? error.message : 'Failed to load game',
      },
      500
    );
  }
});
