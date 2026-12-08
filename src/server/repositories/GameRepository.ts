import { redis } from '@devvit/web/server';
import { DAILY_MOVE_BUDGET } from '../../shared/constants';
import {
  decodeLeaderboardScore,
  leaderboardScore,
} from '../../shared/leaderboard';
import type {
  MoveSuccessResponse,
  StoredDailyPuzzle,
  StoredRun,
  StoredUserStats,
} from '../../shared/gameApi';
import { nextStreakState } from '../../shared/streak';

const CURRENT_KEY = 'game:current';
const PREVIOUS_KEY = 'game:previous';

export function dailyKey(puzzleId: string): string {
  return `game:${puzzleId}:daily`;
}

export function runKey(puzzleId: string, userId: string): string {
  return `game:${puzzleId}:run:${userId}`;
}

export function requestsKey(puzzleId: string): string {
  return `game:${puzzleId}:requests`;
}

function archiveIndexKey(dayKey: string): string {
  return `game:archive:${dayKey}`;
}

function postKey(postId: string): string {
  return `post:${postId}:game`;
}

function userStatsKey(userId: string): string {
  return `user:${userId}:stats`;
}

function leaderboardKey(puzzleId: string): string {
  return `game:${puzzleId}:leaderboard`;
}

function leaderboardNamesKey(puzzleId: string): string {
  return `game:${puzzleId}:leaderboard:names`;
}

export function requestField(userId: string, requestId: string): string {
  return `${userId}:${requestId}`;
}

export class GameRepository {
  async getCurrentPuzzleId(): Promise<string | null> {
    return (await redis.get(CURRENT_KEY)) ?? null;
  }

  async setCurrentPuzzleId(puzzleId: string): Promise<void> {
    await redis.set(CURRENT_KEY, puzzleId);
  }

  async getPreviousPuzzleId(): Promise<string | null> {
    return (await redis.get(PREVIOUS_KEY)) ?? null;
  }

  async setPreviousPuzzleId(puzzleId: string): Promise<void> {
    await redis.set(PREVIOUS_KEY, puzzleId);
  }

  async getDaily(puzzleId: string): Promise<StoredDailyPuzzle | null> {
    const raw = await redis.get(dailyKey(puzzleId));
    if (!raw) {
      return null;
    }
    return JSON.parse(raw) as StoredDailyPuzzle;
  }

  async saveDaily(daily: StoredDailyPuzzle): Promise<void> {
    await redis.set(dailyKey(daily.puzzleId), JSON.stringify(daily));
  }

  async archiveDaily(daily: StoredDailyPuzzle): Promise<StoredDailyPuzzle> {
    const archived: StoredDailyPuzzle = {
      ...daily,
      archivedAt: new Date().toISOString(),
    };
    await this.saveDaily(archived);
    await redis.set(archiveIndexKey(daily.dayKey), daily.puzzleId);
    await this.setPreviousPuzzleId(daily.puzzleId);
    return archived;
  }

  async getRun(puzzleId: string, userId: string): Promise<StoredRun | null> {
    const raw = await redis.get(runKey(puzzleId, userId));
    if (!raw) {
      return null;
    }
    return JSON.parse(raw) as StoredRun;
  }

  async saveRun(run: StoredRun): Promise<void> {
    await redis.set(runKey(run.puzzleId, run.userId), JSON.stringify(run));
  }

  async deleteRun(puzzleId: string, userId: string): Promise<void> {
    await redis.del(runKey(puzzleId, userId));
  }

  /**
   * If a run is still active on an archived daily, seal it as expired.
   */
  async expireActiveRunIfNeeded(run: StoredRun): Promise<StoredRun> {
    if (run.status !== 'active') {
      return run;
    }
    const expired: StoredRun = {
      ...run,
      status: 'expired',
    };
    await this.saveRun(expired);
    return expired;
  }

  async linkPost(postId: string, puzzleId: string): Promise<void> {
    await redis.set(postKey(postId), puzzleId);
  }

  async getPuzzleIdForPost(postId: string): Promise<string | null> {
    return (await redis.get(postKey(postId))) ?? null;
  }

  movesRemaining(movesUsed: number): number {
    return Math.max(0, DAILY_MOVE_BUDGET - movesUsed);
  }

  async getIdempotentResult(
    puzzleId: string,
    userId: string,
    requestId: string
  ): Promise<MoveSuccessResponse | null> {
    const raw = await redis.hGet(
      requestsKey(puzzleId),
      requestField(userId, requestId)
    );
    if (!raw) {
      return null;
    }
    return JSON.parse(raw) as MoveSuccessResponse;
  }

  async saveIdempotentResult(
    puzzleId: string,
    userId: string,
    requestId: string,
    response: MoveSuccessResponse
  ): Promise<void> {
    await redis.hSet(requestsKey(puzzleId), {
      [requestField(userId, requestId)]: JSON.stringify(response),
    });
  }

  async getUserStats(userId: string): Promise<StoredUserStats | null> {
    const raw = await redis.get(userStatsKey(userId));
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<StoredUserStats> & {
      userId: string;
      totalSolves: number;
      bestMoves: number;
      updatedAt: string;
    };
    return {
      ...parsed,
      currentStreak: parsed.currentStreak ?? 0,
      longestStreak: parsed.longestStreak ?? 0,
      ...(parsed.lastSolvedDayKey
        ? { lastSolvedDayKey: parsed.lastSolvedDayKey }
        : {}),
    };
  }

  async saveUserStats(stats: StoredUserStats): Promise<void> {
    await redis.set(userStatsKey(stats.userId), JSON.stringify(stats));
  }

  /**
   * Record a solve. Returns updated stats and whether this was a new personal best.
   */
  async recordSolve(options: {
    userId: string;
    movesUsed: number;
    dayKey: string;
    title: string;
  }): Promise<{ stats: StoredUserStats; isNewPersonalBest: boolean }> {
    const existing = await this.getUserStats(options.userId);
    const now = new Date().toISOString();
    const streak = nextStreakState(existing, options.dayKey);

    if (!existing) {
      const stats: StoredUserStats = {
        userId: options.userId,
        totalSolves: 1,
        bestMoves: options.movesUsed,
        bestDayKey: options.dayKey,
        bestTitle: options.title,
        currentStreak: streak.currentStreak,
        longestStreak: streak.longestStreak,
        lastSolvedDayKey: streak.lastSolvedDayKey,
        updatedAt: now,
      };
      await this.saveUserStats(stats);
      return { stats, isNewPersonalBest: true };
    }

    const isNewPersonalBest = options.movesUsed < existing.bestMoves;
    const sameDay = existing.lastSolvedDayKey === options.dayKey;
    const stats: StoredUserStats = {
      ...existing,
      totalSolves: sameDay ? existing.totalSolves : existing.totalSolves + 1,
      currentStreak: streak.currentStreak,
      longestStreak: streak.longestStreak,
      lastSolvedDayKey: streak.lastSolvedDayKey,
      updatedAt: now,
      ...(isNewPersonalBest
        ? {
            bestMoves: options.movesUsed,
            bestDayKey: options.dayKey,
            bestTitle: options.title,
          }
        : {}),
    };
    await this.saveUserStats(stats);
    return { stats, isNewPersonalBest };
  }

  async recordLeaderboardEntry(options: {
    puzzleId: string;
    userId: string;
    username: string;
    moves: number;
    elapsedMs: number;
  }): Promise<void> {
    await redis.zAdd(leaderboardKey(options.puzzleId), {
      member: options.userId,
      score: leaderboardScore(options.moves, options.elapsedMs),
    });
    await redis.hSet(leaderboardNamesKey(options.puzzleId), {
      [options.userId]: options.username,
    });
  }

  async listLeaderboard(
    puzzleId: string,
    viewerId: string | null,
    limit = 20
  ): Promise<
    Array<{
      rank: number;
      userId: string;
      username: string;
      moves: number;
      elapsedMs: number;
      isYou: boolean;
    }>
  > {
    const rows = await redis.zRange(leaderboardKey(puzzleId), 0, limit - 1, {
      by: 'rank',
    });
    const entries = [];
    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index];
      if (!row) {
        continue;
      }
      const decoded = decodeLeaderboardScore(row.score);
      const storedName = await redis.hGet(
        leaderboardNamesKey(puzzleId),
        row.member
      );
      entries.push({
        rank: index + 1,
        userId: row.member,
        username: storedName || 'Player',
        moves: decoded.moves,
        elapsedMs: decoded.elapsedMs,
        isYou: viewerId != null && row.member === viewerId,
      });
    }
    return entries;
  }

  async usedLayoutSignatures(): Promise<Set<string>> {
    const rows = await redis.hGetAll('game:used-layouts');
    return new Set(Object.keys(rows));
  }

  async layoutWasUsed(signature: string): Promise<boolean> {
    const value = await redis.hGet('game:used-layouts', signature);
    return value != null;
  }

  async markLayoutUsed(signature: string, puzzleId: string): Promise<void> {
    await redis.hSet('game:used-layouts', { [signature]: puzzleId });
  }

  async postedPostId(dayKey: string): Promise<string | null> {
    const value = await redis.hGet('game:posted-days', dayKey);
    if (!value || value === 'pending') {
      return null;
    }
    return value;
  }

  async claimDay(dayKey: string): Promise<boolean> {
    const existing = await redis.hGet('game:posted-days', dayKey);
    if (existing && existing !== 'pending') {
      return false;
    }
    await redis.hSet('game:posted-days', { [dayKey]: 'pending' });
    return true;
  }

  async clearDayClaim(dayKey: string): Promise<void> {
    const existing = await redis.hGet('game:posted-days', dayKey);
    if (existing === 'pending') {
      await redis.hDel('game:posted-days', [dayKey]);
    }
  }

  /** Drop a day marker that points at a missing puzzle. */
  async clearPostedDay(dayKey: string): Promise<void> {
    await redis.hDel('game:posted-days', [dayKey]);
  }

  async markDayPosted(dayKey: string, postId: string): Promise<void> {
    await redis.hSet('game:posted-days', { [dayKey]: postId });
  }

  async queueLevel(member: string, postAtMs: number): Promise<void> {
    await redis.zAdd('game:level-queue', { member, score: postAtMs });
  }

  async queuedLevels(): Promise<{ member: string; score: number }[]> {
    return redis.zRange('game:level-queue', 0, 499, { by: 'rank' });
  }

  async dueLevels(nowMs: number): Promise<{ member: string; score: number }[]> {
    return redis.zRange('game:level-queue', 0, nowMs, { by: 'score' });
  }

  async removeQueued(member: string): Promise<void> {
    await redis.zRem('game:level-queue', [member]);
  }

  async holdPublishLock(dayKey: string): Promise<boolean> {
    const key = `game:publish-lock:${dayKey}`;
    const existing = await redis.get(key);
    if (existing) {
      return false;
    }
    await redis.set(key, '1', {
      expiration: new Date(Date.now() + 120_000),
    });
    return true;
  }

  async releasePublishLock(dayKey: string): Promise<void> {
    await redis.del(`game:publish-lock:${dayKey}`);
  }
}

export const gameRepository = new GameRepository();
