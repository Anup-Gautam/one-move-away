import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildTomorrowTease,
  dayKeyFromDate,
  formatResetCountdown,
  nextDayKey,
  nextResetAt,
  previousDayKey,
  shiftDayKey,
} from './dayCycle.ts';

describe('dayCycle', () => {
  it('formats UTC day keys', () => {
    assert.equal(dayKeyFromDate(new Date('2026-11-26T23:59:59.000Z')), '2026-11-26');
    assert.equal(dayKeyFromDate(new Date('2026-11-27T00:00:00.000Z')), '2026-11-27');
  });

  it('shifts day keys across month boundaries', () => {
    assert.equal(nextDayKey('2026-11-30'), '2026-12-01');
    assert.equal(previousDayKey('2026-12-01'), '2026-11-30');
    assert.equal(shiftDayKey('2026-01-01', -1), '2025-12-31');
  });

  it('computes the next UTC midnight reset', () => {
    const reset = nextResetAt(new Date('2026-11-26T15:30:00.000Z'));
    assert.equal(reset.toISOString(), '2026-11-27T00:00:00.000Z');
  });

  it('formats countdown strings', () => {
    assert.equal(formatResetCountdown(90 * 60 * 1000), '1h 30m');
    assert.equal(formatResetCountdown(45 * 60 * 1000), '45m');
  });

  it('builds a tomorrow tease line', () => {
    const line = buildTomorrowTease({
      nextDayKey: '2026-11-27',
      resetAt: '2026-11-27T00:00:00.000Z',
      now: new Date('2026-11-26T12:00:00.000Z'),
      previousTitle: 'The Brass Zigzag',
    });
    assert.match(line, /2026-11-27/);
    assert.match(line, /12h/);
    assert.match(line, /Brass Zigzag/);
  });
});
