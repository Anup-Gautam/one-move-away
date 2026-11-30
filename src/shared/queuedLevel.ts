import { validateBoard } from './board.ts';
import { DAILY_MOVE_BUDGET, DIRECTIONS, MIRROR_MODES, MIN_SOLUTION_MOVES } from './constants.ts';
import { dayKeyFromDate } from './dayCycle.ts';
import { isSolved, shortestSolution } from './solver.ts';
import type { Board, Direction, MergerPart, MirrorMode, Tile, TileType } from './types.ts';

const TILE_TYPES = new Set<TileType>([
  'empty',
  'wall',
  'source',
  'mirror',
  'concave',
  'convex',
  'merger',
  'circuit',
  'emitter',
  'crystal',
]);

const MERGER_PARTS = new Set<MergerPart>(['a', 'core', 'b']);

export const MAX_QUEUE_BATCH = 14;
const MAX_LEVEL_CHARS = 1800;

export type QueueLevelInput = {
  postAt: string;
  title: string;
  source: { x: number; y: number; direction: Direction };
  crystal: { x: number; y: number; requiredHits?: 1 | 2 };
  tiles: Tile[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readDirection(value: unknown, label: string): Direction {
  if (typeof value !== 'string' || !DIRECTIONS.includes(value as Direction)) {
    throw new Error(`${label} direction must be N, E, S, or W`);
  }
  return value as Direction;
}

function readTile(value: unknown, index: number): Tile {
  if (!isRecord(value)) {
    throw new Error(`Tile ${index + 1} is not an object`);
  }
  if (typeof value.id !== 'string' || value.id.length === 0) {
    throw new Error(`Tile ${index + 1} needs an id`);
  }
  if (typeof value.type !== 'string' || !TILE_TYPES.has(value.type as TileType)) {
    throw new Error(`Tile ${index + 1} has an unknown type`);
  }
  if (typeof value.x !== 'number' || typeof value.y !== 'number') {
    throw new Error(`Tile ${index + 1} needs numeric x and y`);
  }

  const tile: Tile = {
    id: value.id,
    type: value.type as TileType,
    x: value.x,
    y: value.y,
  };

  if (value.direction !== undefined) {
    tile.direction = readDirection(value.direction, `Tile ${index + 1}`);
  }
  if (value.mirror !== undefined) {
    if (
      typeof value.mirror !== 'string' ||
      !MIRROR_MODES.includes(value.mirror as MirrorMode)
    ) {
      throw new Error(`Tile ${index + 1} has an unknown mirror setting`);
    }
    tile.mirror = value.mirror as MirrorMode;
  }
  if (value.targetId !== undefined) {
    if (typeof value.targetId !== 'string') {
      throw new Error(`Tile ${index + 1} targetId must be a string`);
    }
    tile.targetId = value.targetId;
  }
  if (value.groupId !== undefined) {
    if (typeof value.groupId !== 'string') {
      throw new Error(`Tile ${index + 1} groupId must be a string`);
    }
    tile.groupId = value.groupId;
  }
  if (value.part !== undefined) {
    if (typeof value.part !== 'string' || !MERGER_PARTS.has(value.part as MergerPart)) {
      throw new Error(`Tile ${index + 1} part must be a, core, or b`);
    }
    tile.part = value.part as MergerPart;
  }
  if (value.requiredHits !== undefined) {
    if (value.requiredHits !== 1 && value.requiredHits !== 2) {
      throw new Error(`Tile ${index + 1} requiredHits must be 1 or 2`);
    }
    tile.requiredHits = value.requiredHits;
  }

  return tile;
}

/** One queued level, or a pasted array of them. */
export function parseQueueDocument(raw: string): QueueLevelInput[] {
  if (raw.length > MAX_QUEUE_BATCH * MAX_LEVEL_CHARS) {
    throw new Error('Paste is too long. Queue up to 14 levels at a time');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw new Error('Levels must be JSON');
  }

  const rows = Array.isArray(parsed) ? parsed : [parsed];
  if (rows.length === 0) {
    throw new Error('Paste at least one level');
  }
  if (rows.length > MAX_QUEUE_BATCH) {
    throw new Error(`Queue up to ${MAX_QUEUE_BATCH} levels at a time`);
  }

  return rows.map((row, index) => parseQueueLevel(row, index));
}

export function parseQueueLevel(value: unknown, index = 0): QueueLevelInput {
  if (!isRecord(value)) {
    throw new Error(`Level ${index + 1} is not an object`);
  }
  if (typeof value.postAt !== 'string' || Number.isNaN(Date.parse(value.postAt))) {
    throw new Error(`Level ${index + 1} needs a postAt date`);
  }
  if (typeof value.title !== 'string' || value.title.trim().length === 0) {
    throw new Error(`Level ${index + 1} needs a title`);
  }
  if (!isRecord(value.source)) {
    throw new Error(`${value.title} needs a source`);
  }
  if (!isRecord(value.crystal)) {
    throw new Error(`${value.title} needs a crystal`);
  }
  if (typeof value.source.x !== 'number' || typeof value.source.y !== 'number') {
    throw new Error(`${value.title} source needs numeric x and y`);
  }
  if (typeof value.crystal.x !== 'number' || typeof value.crystal.y !== 'number') {
    throw new Error(`${value.title} crystal needs numeric x and y`);
  }
  if (!Array.isArray(value.tiles)) {
    throw new Error(`${value.title} needs a tiles array`);
  }

  const level: QueueLevelInput = {
    postAt: value.postAt,
    title: value.title.trim(),
    source: {
      x: value.source.x,
      y: value.source.y,
      direction: readDirection(value.source.direction, `${value.title} source`),
    },
    crystal: {
      x: value.crystal.x,
      y: value.crystal.y,
    },
    tiles: value.tiles.map((tile, tileIndex) => readTile(tile, tileIndex)),
  };

  if (value.crystal.requiredHits !== undefined) {
    if (value.crystal.requiredHits !== 1 && value.crystal.requiredHits !== 2) {
      throw new Error(`${level.title} crystal requiredHits must be 1 or 2`);
    }
    level.crystal.requiredHits = value.crystal.requiredHits;
  }

  if (JSON.stringify(level).length > MAX_LEVEL_CHARS) {
    throw new Error(`${level.title} is too large to store on a post`);
  }

  return level;
}

export function queueDayKey(level: QueueLevelInput): string {
  return dayKeyFromDate(new Date(level.postAt));
}

/**
 * Same bar as the built-in boards: unsolved, par 8–12, the torch turns,
 * and some piece is clicked more than once on the shortest path.
 */
export function assertQueueLevel(title: string, board: Board): void {
  const validation = validateBoard(board);
  if (!validation.ok) {
    throw new Error(
      `${title}: ${validation.issues.map((issue) => issue.message).join('; ')}`
    );
  }
  if (isSolved(board)) {
    throw new Error(`${title} is already solved`);
  }

  const solution = shortestSolution(board);
  if (!solution) {
    throw new Error(`${title} has no solution`);
  }
  if (solution.length < MIN_SOLUTION_MOVES) {
    throw new Error(`${title} is solved in ${solution.length} moves`);
  }
  if (solution.length > DAILY_MOVE_BUDGET) {
    throw new Error(`${title} needs ${solution.length} moves`);
  }

  const clicks = new Map<string, number>();
  for (const step of solution) {
    clicks.set(step.tileId, (clicks.get(step.tileId) ?? 0) + 1);
  }
  if (!solution.some((step) => step.type === 'ROTATE_SOURCE')) {
    throw new Error(`${title} never turns the torch`);
  }
  if (![...clicks.values()].some((count) => count >= 2)) {
    throw new Error(`${title} can be solved by turning each piece once`);
  }
}
