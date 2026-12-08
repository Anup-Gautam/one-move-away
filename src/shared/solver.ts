import { applyMove } from './actions.ts';
import { traceBeam } from './beamEngine.ts';
import type { Board, MoveAction } from './types.ts';

function encodeBoard(board: Board): string {
  const source = board.tiles.find((tile) => tile.type === 'source');
  const mirrors = board.tiles
    .filter((tile) => tile.type === 'mirror')
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((tile) => `${tile.id}:${tile.mirror}`)
    .join('|');
  return `S:${source?.direction ?? ''}|${mirrors}`;
}

export function availableActions(board: Board): MoveAction[] {
  return board.tiles.flatMap((tile): MoveAction[] => {
    if (tile.type === 'mirror') {
      return [{ type: 'ROTATE_MIRROR', tileId: tile.id }];
    }
    if (tile.type === 'source') {
      return [{ type: 'ROTATE_SOURCE', tileId: tile.id }];
    }
    return [];
  });
}

/**
 * Breadth-first search for a shortest solution.
 * Returns null if unsolvable within maxStates explored boards.
 */
export function shortestSolution(
  initial: Board,
  maxStates = 100_000
): MoveAction[] | null {
  if (traceBeam(initial).hitCrystal) {
    return [];
  }

  const queue: Array<{ board: Board; path: MoveAction[] }> = [
    { board: initial, path: [] },
  ];
  const seen = new Set([encodeBoard(initial)]);
  let head = 0;

  while (head < queue.length) {
    const current = queue[head];
    head += 1;
    if (!current) {
      break;
    }

    for (const action of availableActions(current.board)) {
      const nextBoard = applyMove(current.board, action);
      const key = encodeBoard(nextBoard);
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);

      if (seen.size > maxStates) {
        throw new Error('SOLVER_STATE_LIMIT');
      }

      const nextPath = [...current.path, action];
      if (traceBeam(nextBoard).hitCrystal) {
        return nextPath;
      }

      queue.push({ board: nextBoard, path: nextPath });
    }
  }

  return null;
}

export function isSolved(board: Board): boolean {
  return traceBeam(board).hitCrystal;
}

/**
 * Count distinct solved board states reachable in the shortest number of moves.
 * Useful for verifying multi-path dailies (different routes / configs).
 */
export function countOptimalSolutions(
  initial: Board,
  maxStates = 100_000
): { length: number; count: number } | null {
  if (traceBeam(initial).hitCrystal) {
    return { length: 0, count: 1 };
  }

  const queue: Array<{ board: Board; depth: number }> = [
    { board: initial, depth: 0 },
  ];
  const seen = new Set([encodeBoard(initial)]);
  let head = 0;
  let bestLength: number | null = null;
  const solvedStates = new Set<string>();

  while (head < queue.length) {
    const current = queue[head];
    head += 1;
    if (!current) {
      break;
    }

    if (bestLength !== null && current.depth > bestLength) {
      break;
    }

    for (const action of availableActions(current.board)) {
      const nextBoard = applyMove(current.board, action);
      const key = encodeBoard(nextBoard);
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);

      if (seen.size > maxStates) {
        throw new Error('SOLVER_STATE_LIMIT');
      }

      const depth = current.depth + 1;
      if (traceBeam(nextBoard).hitCrystal) {
        if (bestLength === null) {
          bestLength = depth;
        }
        if (depth === bestLength) {
          solvedStates.add(key);
        }
        continue;
      }

      if (bestLength === null || depth < bestLength) {
        queue.push({ board: nextBoard, depth });
      }
    }
  }

  if (bestLength === null) {
    return null;
  }

  return { length: bestLength, count: solvedStates.size };
}
