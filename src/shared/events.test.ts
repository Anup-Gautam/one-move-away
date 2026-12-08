import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { channelForPuzzle } from './events.ts';

describe('channelForPuzzle', () => {
  it('only allows letters, numbers, and underscores', () => {
    const channel = channelForPuzzle('puzzle:001/2026-11-26');
    assert.match(channel, /^[a-zA-Z0-9_]+$/);
    assert.equal(channel.startsWith('oma_daily_'), true);
  });
});
