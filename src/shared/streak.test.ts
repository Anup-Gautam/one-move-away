import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { nextStreakState, visibleStreak } from './streak.ts';

describe('nextStreakState', () => {
  it('starts a first solve at 1', () => {
    assert.deepEqual(nextStreakState(null, '2026-12-05'), {
      currentStreak: 1,
      longestStreak: 1,
      lastSolvedDayKey: '2026-12-05',
    });
  });

  it('continues after yesterday', () => {
    const next = nextStreakState(
      {
        currentStreak: 3,
        longestStreak: 5,
        lastSolvedDayKey: '2026-12-04',
      },
      '2026-12-05'
    );
    assert.deepEqual(next, {
      currentStreak: 4,
      longestStreak: 5,
      lastSolvedDayKey: '2026-12-05',
    });
  });

  it('raises the longest streak when a run passes it', () => {
    const next = nextStreakState(
      {
        currentStreak: 5,
        longestStreak: 5,
        lastSolvedDayKey: '2026-12-04',
      },
      '2026-12-05'
    );
    assert.equal(next.currentStreak, 6);
    assert.equal(next.longestStreak, 6);
  });

  it('resets after a missed day', () => {
    const next = nextStreakState(
      {
        currentStreak: 4,
        longestStreak: 9,
        lastSolvedDayKey: '2026-12-02',
      },
      '2026-12-05'
    );
    assert.deepEqual(next, {
      currentStreak: 1,
      longestStreak: 9,
      lastSolvedDayKey: '2026-12-05',
    });
  });

  it('keeps the streak if the same day is recorded again', () => {
    const next = nextStreakState(
      {
        currentStreak: 2,
        longestStreak: 4,
        lastSolvedDayKey: '2026-12-05',
      },
      '2026-12-05'
    );
    assert.deepEqual(next, {
      currentStreak: 2,
      longestStreak: 4,
      lastSolvedDayKey: '2026-12-05',
    });
  });
});

describe('visibleStreak', () => {
  it('shows today and yesterday as live', () => {
    assert.equal(
      visibleStreak(
        {
          currentStreak: 3,
          longestStreak: 3,
          lastSolvedDayKey: '2026-12-05',
        },
        '2026-12-05'
      ),
      3
    );
    assert.equal(
      visibleStreak(
        {
          currentStreak: 3,
          longestStreak: 3,
          lastSolvedDayKey: '2026-12-04',
        },
        '2026-12-05'
      ),
      3
    );
  });

  it('hides a broken streak', () => {
    assert.equal(
      visibleStreak(
        {
          currentStreak: 7,
          longestStreak: 7,
          lastSolvedDayKey: '2026-12-01',
        },
        '2026-12-05'
      ),
      0
    );
  });
});
