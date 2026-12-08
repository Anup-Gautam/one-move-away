import { DIRECTIONS, MIRROR_MODES } from './constants.ts';
import type { Board, Direction, MirrorMode, MoveAction, Tile } from './types.ts';

/** Next mirror setting. Order is left → right → through → back. */
export function nextMirrorMode(mode: string | undefined): MirrorMode {
  if (mode === '/' || mode === 'left') {
    return 'right';
  }
  if (mode === '\\' || mode === 'right') {
    return 'through';
  }
  if (mode === 'through') {
    return 'back';
  }
  if (mode === 'back') {
    return 'left';
  }
  return MIRROR_MODES[0];
}

/** Next torch facing. Order is N → E → S → W. */
export function nextDirection(direction: Direction): Direction {
  const index = DIRECTIONS.indexOf(direction);
  return DIRECTIONS[(index + 1) % DIRECTIONS.length] ?? 'E';
}

function updateTiles(
  board: Board,
  changes: Map<string, Partial<Tile>>
): Board {
  return {
    ...board,
    tiles: board.tiles.map((tile) => {
      const patch = changes.get(tile.id);
      if (!patch) {
        return tile;
      }
      return { ...tile, ...patch };
    }),
  };
}

/**
 * Applies a single player action and returns a new board.
 * Does not mutate the input and does not enforce move budgets.
 */
export function applyMove(board: Board, action: MoveAction): Board {
  const selected = board.tiles.find((tile) => tile.id === action.tileId);

  if (!selected) {
    throw new Error('INVALID_TILE');
  }

  const changes = new Map<string, Partial<Tile>>();

  if (action.type === 'ROTATE_MIRROR') {
    if (selected.type !== 'mirror' || !selected.mirror) {
      throw new Error('INVALID_ACTION');
    }

    changes.set(selected.id, {
      mirror: nextMirrorMode(selected.mirror),
    });
  } else if (action.type === 'ROTATE_SOURCE') {
    if (selected.type !== 'source' || !selected.direction) {
      throw new Error('INVALID_ACTION');
    }

    changes.set(selected.id, {
      direction: nextDirection(selected.direction),
    });
  } else {
    const unreachable: never = action;
    throw new Error(`INVALID_ACTION:${String(unreachable)}`);
  }

  return updateTiles(board, changes);
}
