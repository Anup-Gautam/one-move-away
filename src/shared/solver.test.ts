import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applyMove } from './actions.ts';
import { createMinimalBoard, replaceTiles } from './board.ts';
import { DAILY_MOVE_BUDGET, MIN_SOLUTION_MOVES } from './constants.ts';
import {
  countOptimalSolutions,
  isSolved,
  shortestSolution,
} from './solver.ts';
import { PUZZLES } from './puzzles.ts';

describe('shortestSolution', () => {
  it('returns an empty path when the board is already solved', () => {
    const board = createMinimalBoard({
      source: { x: 0, y: 3, direction: 'E' },
      crystal: { x: 6, y: 3 },
    });

    assert.equal(isSolved(board), true);
    assert.deepEqual(shortestSolution(board), []);
  });

  it('finds a one-move mirror fix', () => {
    const board = replaceTiles(
      createMinimalBoard({
        source: { x: 0, y: 3, direction: 'E' },
        crystal: { x: 3, y: 0 },
      }),
      [{ id: 'M1', type: 'mirror', x: 3, y: 3, mirror: 'back' }]
    );

    const solution = shortestSolution(board);
    assert.ok(solution);
    assert.equal(solution.length, 1);
    assert.deepEqual(solution[0], {
      type: 'ROTATE_MIRROR',
      tileId: 'M1',
    });

    const solved = applyMove(board, solution[0]!);
    assert.equal(isSolved(solved), true);
  });

  it('returns null for an unsolvable board', () => {
    const board = replaceTiles(
      createMinimalBoard({
        source: { x: 0, y: 3, direction: 'E' },
        crystal: { x: 6, y: 0 },
      }),
      [{ id: 'W1', type: 'wall', x: 1, y: 3 }]
    );

    assert.equal(shortestSolution(board), null);
  });
});

describe('daily puzzles', () => {
  it('publishes at least six verified boards', () => {
    assert.ok(PUZZLES.length >= 6);
  });

  for (const puzzle of PUZZLES) {
    it(`${puzzle.id} starts unsolved, solvable within budget, optimal >= ${MIN_SOLUTION_MOVES}`, () => {
      assert.equal(isSolved(puzzle.board), false);
      assert.ok(puzzle.minSolutionMoves >= MIN_SOLUTION_MOVES);
      assert.ok(puzzle.minSolutionMoves <= DAILY_MOVE_BUDGET);

      const solution = shortestSolution(puzzle.board);
      assert.ok(solution);
      assert.equal(solution.length, puzzle.minSolutionMoves);

      const routes = countOptimalSolutions(puzzle.board);
      assert.ok(routes);
      assert.equal(routes.length, puzzle.minSolutionMoves);
      assert.equal(routes.count, puzzle.optimalRoutes);

      const solved = solution.reduce(
        (board, action) => applyMove(board, action),
        puzzle.board
      );
      assert.equal(isSolved(solved), true);
    });
  }

  for (const puzzle of PUZZLES) {
    it(`${puzzle.id} is not solved by turning each piece once`, () => {
      const solution = shortestSolution(puzzle.board);
      assert.ok(solution);
      const clicks = new Map<string, number>();
      for (const step of solution) {
        clicks.set(step.tileId, (clicks.get(step.tileId) ?? 0) + 1);
      }
      const turnsTorch = solution.some((step) => step.type === 'ROTATE_SOURCE');
      const repeatsAPiece = [...clicks.values()].some((count) => count >= 2);
      assert.ok(turnsTorch);
      assert.ok(repeatsAPiece);
    });
  }
});
