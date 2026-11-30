import { layoutSignature } from './board.ts';
import { PUZZLES } from './puzzles.ts';
import { assertQueueLevel } from './queuedLevel.ts';
import type { Board } from './types.ts';

/**
 * Last-resort board for a day whose queue is empty and whose built-in
 * boards were already posted. Adds one off-path wall so the layout is not
 * the same as a board that already shipped.
 */
export function uniqueFallback(
  dayKey: string,
  used: ReadonlySet<string>
): Board | null {
  if (PUZZLES.length === 0) {
    return null;
  }

  const salt = [...dayKey].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  const tries = Math.min(PUZZLES.length * 8, 40);

  for (let attempt = 0; attempt < tries; attempt += 1) {
    const puzzle = PUZZLES[(salt + attempt) % PUZZLES.length];
    if (!puzzle) {
      continue;
    }

    const board = structuredClone(puzzle.board);
    const empties = board.tiles.filter((tile) => tile.type === 'empty');
    const tile = empties[(salt + attempt) % empties.length];
    if (!tile) {
      continue;
    }

    tile.type = 'wall';
    tile.id = `spare-${dayKey}-${attempt}`;
    if (used.has(layoutSignature(board))) {
      continue;
    }

    try {
      assertQueueLevel('Backup Lamp', board);
    } catch {
      continue;
    }

    return board;
  }

  return null;
}
