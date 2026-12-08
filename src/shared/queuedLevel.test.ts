import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PUZZLES } from './puzzles.ts';
import { assertQueueLevel, parseQueueDocument } from './queuedLevel.ts';

describe('queued levels', () => {
  it('rejects text that is not JSON', () => {
    assert.throws(() => parseQueueDocument('nope'), /JSON/);
  });

  it('reads one level object', () => {
    const [level] = parseQueueDocument(
      JSON.stringify({
        postAt: '2026-12-09T00:05:00Z',
        title: 'Example',
        source: { x: 0, y: 0, direction: 'E' },
        crystal: { x: 1, y: 0 },
        tiles: [],
      })
    );
    assert.equal(level?.title, 'Example');
    assert.equal(level?.source.direction, 'E');
  });

  it('accepts the built-in boards', () => {
    for (const puzzle of PUZZLES) {
      assertQueueLevel(puzzle.title, puzzle.board);
    }
  });
});
