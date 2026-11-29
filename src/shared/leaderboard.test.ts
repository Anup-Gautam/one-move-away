import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  decodeLeaderboardScore,
  elapsedMsBetween,
  leaderboardScore,
} from './leaderboard.ts';

describe('leaderboardScore', () => {
  it('ranks fewer moves ahead of a faster longer solve', () => {
    const fewerMoves = leaderboardScore(9, 120_000);
    const moreMoves = leaderboardScore(10, 1_000);
    assert.ok(fewerMoves < moreMoves);
  });

  it('ranks the faster solve first when the move count matches', () => {
    const faster = leaderboardScore(9, 30_000);
    const slower = leaderboardScore(9, 90_000);
    assert.ok(faster < slower);
    assert.equal(decodeLeaderboardScore(faster).moves, 9);
    assert.equal(decodeLeaderboardScore(faster).elapsedMs, 30_000);
  });

  it('measures solve time from the run start', () => {
    assert.equal(
      elapsedMsBetween(
        '2026-11-29T00:00:00.000Z',
        '2026-11-29T00:01:05.000Z'
      ),
      65_000
    );
  });
});
