import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applyMove } from './actions.ts';
import { createMinimalBoard, replaceTiles } from './board.ts';

describe('applyMove', () => {
  it('cycles a mirror through four settings without mutating the input', () => {
    const board = replaceTiles(
      createMinimalBoard({
        source: { x: 0, y: 3, direction: 'E' },
        crystal: { x: 6, y: 0 },
      }),
      [{ id: 'M1', type: 'mirror', x: 2, y: 3, mirror: 'left' }]
    );

    const next = applyMove(board, {
      type: 'ROTATE_MIRROR',
      tileId: 'M1',
    });

    const original = board.tiles.find((tile) => tile.id === 'M1');
    const updated = next.tiles.find((tile) => tile.id === 'M1');
    assert.equal(original?.mirror, 'left');
    assert.equal(updated?.mirror, 'right');

    const through = applyMove(next, { type: 'ROTATE_MIRROR', tileId: 'M1' });
    const back = applyMove(through, { type: 'ROTATE_MIRROR', tileId: 'M1' });
    const around = applyMove(back, { type: 'ROTATE_MIRROR', tileId: 'M1' });
    assert.equal(through.tiles.find((tile) => tile.id === 'M1')?.mirror, 'through');
    assert.equal(back.tiles.find((tile) => tile.id === 'M1')?.mirror, 'back');
    assert.equal(around.tiles.find((tile) => tile.id === 'M1')?.mirror, 'left');
  });

  it('rotates the torch N → E → S → W', () => {
    const board = createMinimalBoard({
      source: { x: 0, y: 3, direction: 'N' },
      crystal: { x: 6, y: 0 },
    });
    const east = applyMove(board, { type: 'ROTATE_SOURCE', tileId: 'source' });
    const south = applyMove(east, { type: 'ROTATE_SOURCE', tileId: 'source' });
    assert.equal(board.tiles.find((tile) => tile.id === 'source')?.direction, 'N');
    assert.equal(east.tiles.find((tile) => tile.id === 'source')?.direction, 'E');
    assert.equal(south.tiles.find((tile) => tile.id === 'source')?.direction, 'S');
  });

  it('rejects rotating a non-mirror tile', () => {
    const board = createMinimalBoard();
    assert.throws(
      () =>
        applyMove(board, {
          type: 'ROTATE_MIRROR',
          tileId: 'source',
        }),
      /INVALID_ACTION/
    );
  });

  it('rejects unknown tile ids', () => {
    const board = createMinimalBoard();
    assert.throws(
      () =>
        applyMove(board, {
          type: 'ROTATE_MIRROR',
          tileId: 'missing',
        }),
      /INVALID_TILE/
    );
  });
});
