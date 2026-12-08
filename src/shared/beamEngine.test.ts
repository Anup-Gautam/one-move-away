import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createMinimalBoard } from './board.ts';
import { BOARD_WIDTH } from './constants.ts';
import { mirrorExit, traceBeam } from './beamEngine.ts';
import { MIRROR_MODES } from './constants.ts';
import type { Direction } from './types.ts';
import type { Board, Tile } from './types.ts';

function replaceTile(board: Board, next: Tile): Board {
  return {
    ...board,
    tiles: board.tiles.map((tile) =>
      tile.x === next.x && tile.y === next.y ? next : tile
    ),
  };
}

describe('mirrorExit', () => {
  it('turns a cardinal beam left or right', () => {
    assert.equal(mirrorExit('left', 'E'), 'N');
    assert.equal(mirrorExit('left', 'N'), 'W');
    assert.equal(mirrorExit('left', 'W'), 'S');
    assert.equal(mirrorExit('left', 'S'), 'E');
    assert.equal(mirrorExit('right', 'E'), 'S');
    assert.equal(mirrorExit('right', 'S'), 'W');
    assert.equal(mirrorExit('right', 'W'), 'N');
    assert.equal(mirrorExit('right', 'N'), 'E');
  });

  it('passes a beam through or bounces it back', () => {
    assert.equal(mirrorExit('through', 'E'), 'E');
    assert.equal(mirrorExit('back', 'E'), 'W');
    assert.equal(mirrorExit('back', 'N'), 'S');
  });

  it('folds a diagonal lens beam onto a cardinal', () => {
    assert.equal(mirrorExit('left', 'NE'), 'N');
    assert.equal(mirrorExit('right', 'NE'), 'E');
    assert.equal(mirrorExit('through', 'SE'), 'SE');
    assert.equal(mirrorExit('back', 'SE'), 'NW');
  });

  it('covers every mode and cardinal direction', () => {
    const directions: Direction[] = ['N', 'E', 'S', 'W'];
    for (const mode of MIRROR_MODES) {
      for (const direction of directions) {
        assert.ok(mirrorExit(mode, direction));
      }
    }
  });
});

describe('traceBeam', () => {
  it('sends a straight beam to the grid boundary', () => {
    const board = createMinimalBoard({
      source: { x: 0, y: 3, direction: 'E' },
      crystal: { x: 6, y: 0 },
    });

    const result = traceBeam(board);

    assert.equal(result.hitCrystal, false);
    assert.equal(result.terminatedBy, 'boundary');
    assert.deepEqual(result.segments[0]?.from, { x: 0, y: 3 });
    assert.deepEqual(result.segments.at(-1)?.to, {
      x: BOARD_WIDTH - 1,
      y: 3,
    });
    assert.equal(result.segments.length, BOARD_WIDTH - 1);
  });

  it('turns eastbound light north with a left mirror', () => {
    let board = createMinimalBoard({
      source: { x: 0, y: 3, direction: 'E' },
      crystal: { x: 6, y: 0 },
    });
    board = replaceTile(board, {
      id: 'mirror_1',
      type: 'mirror',
      x: 2,
      y: 3,
      mirror: 'left',
    });

    const result = traceBeam(board);

    assert.equal(result.terminatedBy, 'boundary');
    assert.ok(
      result.segments.some(
        (segment) =>
          segment.from.x === 2 &&
          segment.from.y === 3 &&
          segment.to.x === 2 &&
          segment.to.y === 2
      )
    );
  });

  it('turns eastbound light south with a right mirror', () => {
    let board = createMinimalBoard({
      source: { x: 0, y: 3, direction: 'E' },
      crystal: { x: 6, y: 0 },
    });
    board = replaceTile(board, {
      id: 'mirror_1',
      type: 'mirror',
      x: 2,
      y: 3,
      mirror: 'right',
    });

    const result = traceBeam(board);

    assert.ok(
      result.segments.some(
        (segment) =>
          segment.from.x === 2 &&
          segment.from.y === 3 &&
          segment.to.x === 2 &&
          segment.to.y === 4
      )
    );
  });

  it('stops on a circuit and leaves the linked torch dark until the beam lands', () => {
    let board = createMinimalBoard({
      source: { x: 0, y: 3, direction: 'E' },
      crystal: { x: 6, y: 0 },
    });
    board = replaceTile(board, {
      id: 'circuit_1',
      type: 'circuit',
      x: 2,
      y: 4,
      targetId: 'emitter_1',
    });
    board = replaceTile(board, {
      id: 'emitter_1',
      type: 'emitter',
      x: 6,
      y: 2,
      direction: 'N',
    });

    const missed = traceBeam(board);
    assert.equal(missed.hitCrystal, false);
    assert.equal(missed.terminatedBy, 'boundary');
    assert.deepEqual(missed.poweredCircuitIds, []);
    assert.deepEqual(missed.poweredEmitterIds, []);

    board = replaceTile(board, {
      id: 'mirror_1',
      type: 'mirror',
      x: 2,
      y: 3,
      mirror: 'right',
    });

    const hit = traceBeam(board);
    assert.equal(hit.paths[0]?.hitCrystal, false);
    assert.equal(hit.paths[0]?.terminatedBy, 'circuit');
    assert.deepEqual(hit.poweredCircuitIds, ['circuit_1']);
    assert.deepEqual(hit.poweredEmitterIds, ['emitter_1']);
    assert.equal(hit.paths.length, 2);
    assert.equal(hit.paths[1]?.originId, 'emitter_1');
    assert.equal(hit.paths[1]?.hitCrystal, true);
    assert.equal(hit.hitCrystal, true);
    assert.equal(hit.terminatedBy, 'crystal');
  });

  it('sends light through a concave lens at two 45° angles', () => {
    let board = createMinimalBoard({
      source: { x: 0, y: 3, direction: 'E' },
      crystal: { x: 6, y: 3 },
    });
    board = replaceTile(board, {
      id: 'crystal',
      type: 'crystal',
      x: 6,
      y: 3,
      requiredHits: 2,
    });
    board = replaceTile(board, {
      id: 'concave_1',
      type: 'concave',
      x: 1,
      y: 3,
      direction: 'E',
    });
    board = replaceTile(board, {
      id: 'north_catch',
      type: 'mirror',
      x: 3,
      y: 1,
      mirror: 'right',
    });
    board = replaceTile(board, {
      id: 'north_drop',
      type: 'mirror',
      x: 6,
      y: 1,
      mirror: 'right',
    });
    board = replaceTile(board, {
      id: 'south_catch',
      type: 'mirror',
      x: 3,
      y: 5,
      mirror: 'right',
    });

    const partial = traceBeam(board);
    assert.equal(
      partial.segments.some(
        (segment) =>
          segment.from.x === 1 &&
          segment.from.y === 3 &&
          segment.to.x === 2 &&
          segment.to.y === 2
      ),
      true
    );
    assert.equal(partial.crystalHits, 1);
    assert.equal(partial.hitCrystal, false);

    board = replaceTile(board, {
      id: 'south_catch',
      type: 'mirror',
      x: 3,
      y: 5,
      mirror: 'left',
    });
    board = replaceTile(board, {
      id: 'south_rise',
      type: 'mirror',
      x: 6,
      y: 5,
      mirror: 'left',
    });

    const solved = traceBeam(board);
    assert.equal(solved.crystalHits, 2);
    assert.equal(solved.hitCrystal, true);
  });

  it('stops at a wall', () => {
    let board = createMinimalBoard({
      source: { x: 0, y: 3, direction: 'E' },
      crystal: { x: 6, y: 3 },
    });
    board = replaceTile(board, {
      id: 'wall_1',
      type: 'wall',
      x: 3,
      y: 3,
    });

    const result = traceBeam(board);

    assert.equal(result.hitCrystal, false);
    assert.equal(result.terminatedBy, 'wall');
  });

  it('marks the puzzle solved when the beam reaches the crystal', () => {
    const board = createMinimalBoard({
      source: { x: 0, y: 3, direction: 'E' },
      crystal: { x: 6, y: 3 },
    });

    const result = traceBeam(board);

    assert.equal(result.hitCrystal, true);
    assert.equal(result.terminatedBy, 'crystal');
    assert.deepEqual(result.segments.at(-1)?.to, { x: 6, y: 3 });
  });

  it('terminates safely when a reflection loop is detected', () => {
    // Rectangle loop: source sits on the bottom edge of the cycle.
    let board = createMinimalBoard({
      source: { x: 2, y: 3, direction: 'E' },
      crystal: { x: 6, y: 0 },
    });

    board = replaceTile(board, {
      id: 'm1',
      type: 'mirror',
      x: 3,
      y: 3,
      mirror: 'left',
    });
    board = replaceTile(board, {
      id: 'm2',
      type: 'mirror',
      x: 3,
      y: 1,
      mirror: 'left',
    });
    board = replaceTile(board, {
      id: 'm3',
      type: 'mirror',
      x: 1,
      y: 1,
      mirror: 'left',
    });
    board = replaceTile(board, {
      id: 'm4',
      type: 'mirror',
      x: 1,
      y: 3,
      mirror: 'left',
    });

    const result = traceBeam(board);

    assert.equal(result.hitCrystal, false);
    assert.equal(result.terminatedBy, 'loop');
    assert.ok(result.segments.length > 0);
  });

  it('is deterministic for the same board', () => {
    let board = createMinimalBoard({
      source: { x: 0, y: 3, direction: 'E' },
      crystal: { x: 6, y: 3 },
    });
    board = replaceTile(board, {
      id: 'mirror_1',
      type: 'mirror',
      x: 4,
      y: 3,
      mirror: 'left',
    });

    assert.deepEqual(traceBeam(board), traceBeam(board));
  });

  it('merges two lens beams into one outgoing laser', () => {
    let board = createMinimalBoard({
      source: { x: 0, y: 3, direction: 'E' },
      crystal: { x: 6, y: 3 },
    });
    board = replaceTile(board, {
      id: 'concave_1',
      type: 'concave',
      x: 1,
      y: 3,
      direction: 'E',
    });
    board = replaceTile(board, {
      id: 'wing_a',
      type: 'merger',
      x: 2,
      y: 2,
      direction: 'E',
      groupId: 'lens',
      part: 'a',
    });
    board = replaceTile(board, {
      id: 'core',
      type: 'merger',
      x: 2,
      y: 3,
      direction: 'E',
      groupId: 'lens',
      part: 'core',
    });
    board = replaceTile(board, {
      id: 'wing_b',
      type: 'merger',
      x: 2,
      y: 4,
      direction: 'E',
      groupId: 'lens',
      part: 'b',
    });

    const result = traceBeam(board);
    assert.deepEqual(result.poweredMergerIds, ['lens']);
    assert.equal(result.hitCrystal, true);
    assert.equal(
      result.paths.some((path) => path.originId === 'merger-lens' && path.hitCrystal),
      true
    );
  });
});
