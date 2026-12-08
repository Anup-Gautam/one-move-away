/**
 * Builds a 30-day local level pack: concave / convex lenses, bricks,
 * mirrors, relays, and merger glass.
 *
 * Starts from proven lit geometries (variants of the bundled machines),
 * reverse-scrambles until each board meets the publish bar.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { layoutSignature } from '../src/shared/board.ts';
import { DIRECTIONS, MIRROR_MODES } from '../src/shared/constants.ts';
import { boardFromParts, PUZZLES } from '../src/shared/puzzles.ts';
import { assertQueueLevel } from '../src/shared/queuedLevel.ts';
import { applyMove } from '../src/shared/actions.ts';
import {
  availableActions,
  isSolved,
  shortestSolution,
} from '../src/shared/solver.ts';
import type { Board, Direction, MirrorMode, Tile } from '../src/shared/types.ts';

type Crystal = { x: number; y: number; requiredHits?: 1 | 2 };

type Template = {
  title: string;
  difficulty: 'medium' | 'hard';
  source: { x: number; y: number; direction: Direction };
  crystal: Crystal;
  tiles: Tile[];
};

const MODES = [...MIRROR_MODES] as MirrorMode[];
const DIRS = [...DIRECTIONS] as Direction[];

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rand: () => number, items: readonly T[]): T {
  return items[Math.floor(rand() * items.length)] as T;
}

function overlays(tiles: Tile[]): Tile[] {
  return tiles.filter((tile) => tile.type !== 'crystal' && tile.type !== 'source');
}

function boardOf(template: Template): Board {
  return boardFromParts(template.source, template.crystal, overlays(template.tiles));
}

function fromBoard(template: Template, board: Board): Template {
  const source = board.tiles.find((tile) => tile.type === 'source');
  if (!source?.direction) {
    throw new Error(`${template.title} lost its torch`);
  }
  return {
    ...template,
    source: { x: source.x, y: source.y, direction: source.direction },
    tiles: board.tiles.filter(
      (tile) => tile.type !== 'empty' && tile.type !== 'source'
    ),
  };
}

function solvedBoard(puzzleIndex: number): Board {
  const puzzle = PUZZLES[puzzleIndex];
  if (!puzzle) {
    throw new Error(`Missing puzzle ${puzzleIndex}`);
  }
  let board = puzzle.board;
  const solution = shortestSolution(board);
  if (!solution) {
    throw new Error(`Puzzle ${puzzle.id} has no solution`);
  }
  for (const step of solution) {
    board = applyMove(board, step);
  }
  if (!isSolved(board)) {
    throw new Error(`Puzzle ${puzzle.id} did not light after its solution`);
  }
  return board;
}

function boardToTemplate(
  title: string,
  difficulty: 'medium' | 'hard',
  board: Board,
  extraWalls: Array<{ id: string; x: number; y: number }> = []
): Template {
  const source = board.tiles.find((tile) => tile.type === 'source');
  const crystal = board.tiles.find((tile) => tile.type === 'crystal');
  if (!source?.direction || !crystal) {
    throw new Error(`${title} is missing torch or crystal`);
  }

  const occupied = new Set(
    board.tiles
      .filter((tile) => tile.type !== 'empty')
      .map((tile) => `${tile.x},${tile.y}`)
  );

  const baseTiles = board.tiles.filter(
    (tile) => tile.type !== 'empty' && tile.type !== 'source'
  );

  const crystalSpec: Crystal = {
    x: crystal.x,
    y: crystal.y,
    ...(crystal.requiredHits === 1 || crystal.requiredHits === 2
      ? { requiredHits: crystal.requiredHits }
      : {}),
  };

  const walls: Tile[] = [];
  for (const wall of extraWalls) {
    const key = `${wall.x},${wall.y}`;
    if (occupied.has(key)) {
      continue;
    }
    const trial = {
      title,
      difficulty,
      source: { x: source.x, y: source.y, direction: source.direction },
      crystal: crystalSpec,
      tiles: [...baseTiles, ...walls, { id: wall.id, type: 'wall' as const, x: wall.x, y: wall.y }],
    };
    try {
      if (!isSolved(boardOf(trial))) {
        continue;
      }
    } catch {
      continue;
    }
    occupied.add(key);
    walls.push({ id: wall.id, type: 'wall', x: wall.x, y: wall.y });
  }

  if (walls.length < 2) {
    // Sweep empty cells for bricks that keep the crystal lit.
    let wallIndex = walls.length;
    for (let y = 0; y < 10 && walls.length < 4; y += 1) {
      for (let x = 0; x < 10 && walls.length < 4; x += 1) {
        const key = `${x},${y}`;
        if (occupied.has(key)) {
          continue;
        }
        const id = `WA${wallIndex}`;
        const trial = {
          title,
          difficulty,
          source: { x: source.x, y: source.y, direction: source.direction },
          crystal: crystalSpec,
          tiles: [...baseTiles, ...walls, { id, type: 'wall' as const, x, y }],
        };
        try {
          if (!isSolved(boardOf(trial))) {
            continue;
          }
        } catch {
          continue;
        }
        occupied.add(key);
        walls.push({ id, type: 'wall', x, y });
        wallIndex += 1;
      }
    }
  }

  if (walls.length < 2) {
    throw new Error(`${title} could not place enough safe bricks`);
  }

  return {
    title,
    difficulty,
    source: { x: source.x, y: source.y, direction: source.direction },
    crystal: crystalSpec,
    tiles: [...baseTiles, ...walls],
  };
}

/** Shift a solved board's pieces, keep torch/crystal, drop conflicts. */
function shiftTemplate(
  base: Template,
  title: string,
  difficulty: 'medium' | 'hard',
  dx: number,
  dy: number,
  extraWalls: Array<{ id: string; x: number; y: number }> = []
): Template | null {
  const shift = (x: number, y: number) => ({ x: x + dx, y: y + dy });
  const inBounds = (x: number, y: number) =>
    x >= 0 && x < 10 && y >= 0 && y < 10;

  const sourcePos = shift(base.source.x, base.source.y);
  const crystalPos = shift(base.crystal.x, base.crystal.y);
  if (!inBounds(sourcePos.x, sourcePos.y) || !inBounds(crystalPos.x, crystalPos.y)) {
    return null;
  }

  const tiles: Tile[] = [];
  const occupied = new Set<string>([
    `${sourcePos.x},${sourcePos.y}`,
    `${crystalPos.x},${crystalPos.y}`,
  ]);

  for (const tile of overlays(base.tiles)) {
    const next = shift(tile.x, tile.y);
    if (!inBounds(next.x, next.y)) {
      return null;
    }
    const key = `${next.x},${next.y}`;
    if (occupied.has(key)) {
      return null;
    }
    occupied.add(key);
    tiles.push({ ...tile, x: next.x, y: next.y });
  }

  if (base.crystal.requiredHits) {
    tiles.push({
      id: 'crystal',
      type: 'crystal',
      x: crystalPos.x,
      y: crystalPos.y,
      requiredHits: base.crystal.requiredHits,
    });
    // boardFromParts also places crystal; remove duplicate via overlays filter
  }

  for (const wall of extraWalls) {
    const key = `${wall.x},${wall.y}`;
    if (occupied.has(key) || !inBounds(wall.x, wall.y)) {
      continue;
    }
    occupied.add(key);
    tiles.push({ id: wall.id, type: 'wall', x: wall.x, y: wall.y });
  }

  const candidate: Template = {
    title,
    difficulty,
    source: { ...sourcePos, direction: base.source.direction },
    crystal: {
      ...crystalPos,
      ...(base.crystal.requiredHits
        ? { requiredHits: base.crystal.requiredHits }
        : {}),
    },
    tiles,
  };

  try {
    if (!isSolved(boardOf(candidate))) {
      return null;
    }
  } catch {
    return null;
  }
  return candidate;
}

function scrambleFromSolved(
  solved: Template,
  rand: () => number,
  used: Set<string>
): Template | null {
  const sourceId =
    boardOf(solved).tiles.find((tile) => tile.type === 'source')?.id ?? 'source';
  const mirrorIds = boardOf(solved)
    .tiles.filter((tile) => tile.type === 'mirror')
    .map((tile) => tile.id);

  for (let round = 0; round < 2500; round += 1) {
    let board = boardOf(solved);

    // Odd torch turns + odd focus-mirror turns so the scramble cannot cancel.
    const torchTurns = 1 + (Math.floor(rand() * 2) * 2); // 1 or 3
    for (let i = 0; i < torchTurns; i += 1) {
      board = applyMove(board, { type: 'ROTATE_SOURCE', tileId: sourceId });
    }
    if (mirrorIds.length > 0) {
      const focus = pick(rand, mirrorIds);
      const focusTurns = 2 + Math.floor(rand() * 2); // 2 or 3 → guarantees a double-click in undo sense
      for (let i = 0; i < focusTurns; i += 1) {
        board = applyMove(board, { type: 'ROTATE_MIRROR', tileId: focus });
      }
      // Second mirror nudged once so the shortest path rarely stays "each once".
      const other = mirrorIds.find((id) => id !== focus);
      if (other && rand() > 0.35) {
        board = applyMove(board, { type: 'ROTATE_MIRROR', tileId: other });
      }
    }

    const steps = 8 + Math.floor(rand() * 18);
    for (let i = 0; i < steps; i += 1) {
      const actions = availableActions(board);
      if (actions.length === 0) {
        break;
      }
      board = applyMove(board, pick(rand, actions));
    }

    const candidate = fromBoard(solved, board);
    try {
      assertQueueLevel(candidate.title, board);
      const signature = layoutSignature(board);
      if (used.has(signature)) {
        continue;
      }
      used.add(signature);
      return candidate;
    } catch {
      // keep scrambling
    }
  }
  return null;
}

function toPacked(level: Template) {
  return {
    title: level.title,
    difficulty: level.difficulty,
    source: level.source,
    crystal: level.crystal,
    tiles: overlays(level.tiles).map((tile) => {
      const packed: Record<string, unknown> = {
        id: tile.id,
        type: tile.type,
        x: tile.x,
        y: tile.y,
      };
      if (tile.mirror) packed.mirror = tile.mirror;
      if (tile.direction) packed.direction = tile.direction;
      if (tile.targetId) packed.targetId = tile.targetId;
      if (tile.groupId) packed.groupId = tile.groupId;
      if (tile.part) packed.part = tile.part;
      if (tile.requiredHits) packed.requiredHits = tile.requiredHits;
      return packed;
    }),
  };
}

const lit001 = solvedBoard(0);
const lit002 = solvedBoard(1);
const lit003 = solvedBoard(2);
const lit004 = solvedBoard(3);
const lit005 = solvedBoard(4);
const lit006 = solvedBoard(5);
const lit007 = solvedBoard(6);

const base001 = boardToTemplate('base-001', 'medium', lit001);
const base002 = boardToTemplate('base-002', 'medium', lit002);
const base003 = boardToTemplate('base-003', 'medium', lit003);
const base004 = boardToTemplate('base-004', 'hard', lit004);
const base005 = boardToTemplate('base-005', 'hard', lit005);
const base006 = boardToTemplate('base-006', 'hard', lit006);
const base007 = boardToTemplate('base-007', 'hard', lit007);

function fromPublishedStart(
  puzzleIndex: number,
  title: string,
  difficulty: 'medium' | 'hard',
  wallHints: Array<{ id: string; x: number; y: number }>,
  used: Set<string>
): Template | null {
  const puzzle = PUZZLES[puzzleIndex];
  if (!puzzle) {
    return null;
  }

  const source = puzzle.board.tiles.find((tile) => tile.type === 'source');
  const crystal = puzzle.board.tiles.find((tile) => tile.type === 'crystal');
  if (!source?.direction || !crystal) {
    return null;
  }

  const occupied = new Set(
    puzzle.board.tiles
      .filter((tile) => tile.type !== 'empty')
      .map((tile) => `${tile.x},${tile.y}`)
  );
  const baseTiles = puzzle.board.tiles.filter(
    (tile) => tile.type !== 'empty' && tile.type !== 'source'
  );
  const crystalSpec: Crystal = {
    x: crystal.x,
    y: crystal.y,
    ...(crystal.requiredHits === 1 || crystal.requiredHits === 2
      ? { requiredHits: crystal.requiredHits }
      : {}),
  };

  const walls: Tile[] = [];
  const tryWall = (id: string, x: number, y: number): boolean => {
    const key = `${x},${y}`;
    if (occupied.has(key)) {
      return false;
    }
    const trialTiles = [...baseTiles, ...walls, { id, type: 'wall' as const, x, y }];
    const trialBoard = boardFromParts(
      { x: source.x, y: source.y, direction: source.direction },
      crystalSpec,
      trialTiles.filter((tile) => tile.type !== 'crystal')
    );
    try {
      assertQueueLevel(title, trialBoard);
    } catch {
      return false;
    }
    occupied.add(key);
    walls.push({ id, type: 'wall', x, y });
    return true;
  };

  for (const wall of wallHints) {
    tryWall(wall.id, wall.x, wall.y);
  }
  let auto = 0;
  for (let y = 0; y < 10 && walls.length < 3; y += 1) {
    for (let x = 0; x < 10 && walls.length < 3; x += 1) {
      if (tryWall(`WB${auto}`, x, y)) {
        auto += 1;
      }
    }
  }
  if (walls.length === 0) {
    return null;
  }

  const level: Template = {
    title,
    difficulty,
    source: { x: source.x, y: source.y, direction: source.direction },
    crystal: crystalSpec,
    tiles: [...baseTiles, ...walls],
  };
  const signature = layoutSignature(boardOf(level));
  if (used.has(signature)) {
    return null;
  }
  used.add(signature);
  return level;
}

const SPECS: Array<{
  title: string;
  difficulty: 'medium' | 'hard';
  base: Template;
  puzzleIndex: number;
  walls: Array<{ id: string; x: number; y: number }>;
  dx?: number;
  dy?: number;
}> = [
  {
    title: 'Twin Prism',
    difficulty: 'medium',
    base: base001,
    puzzleIndex: 0,
    walls: [
      { id: 'W2', x: 1, y: 0 },
      { id: 'W3', x: 4, y: 4 },
      { id: 'W4', x: 6, y: 4 },
    ],
  },
  {
    title: 'Brick Bifurcate',
    difficulty: 'medium',
    base: base007,
    puzzleIndex: 6,
    walls: [
      { id: 'W2', x: 2, y: 5 },
      { id: 'W3', x: 3, y: 2 },
      { id: 'W4', x: 3, y: 8 },
      { id: 'W5', x: 7, y: 4 },
    ],
  },
  {
    title: 'Glass Throat',
    difficulty: 'hard',
    base: base005,
    puzzleIndex: 4,
    walls: [
      { id: 'W2', x: 2, y: 4 },
      { id: 'W3', x: 6, y: 4 },
      { id: 'W4', x: 1, y: 2 },
    ],
  },
  {
    title: 'Downward Join',
    difficulty: 'hard',
    base: base006,
    puzzleIndex: 5,
    walls: [
      { id: 'W2', x: 1, y: 5 },
      { id: 'W3', x: 7, y: 5 },
      { id: 'W4', x: 3, y: 8 },
    ],
  },
  {
    title: 'Relay Bend Brick',
    difficulty: 'hard',
    base: base004,
    puzzleIndex: 3,
    walls: [
      { id: 'W2', x: 1, y: 8 },
      { id: 'W3', x: 4, y: 4 },
      { id: 'W4', x: 5, y: 2 },
      { id: 'W5', x: 8, y: 6 },
    ],
  },
  {
    title: 'Open Brickway',
    difficulty: 'medium',
    base: base001,
    puzzleIndex: 0,
    walls: [
      { id: 'W2', x: 3, y: 8 },
      { id: 'W3', x: 4, y: 3 },
      { id: 'W4', x: 6, y: 7 },
      { id: 'W5', x: 9, y: 3 },
    ],
  },
  {
    title: 'Brass Wall Zig',
    difficulty: 'medium',
    base: base007,
    puzzleIndex: 6,
    walls: [
      { id: 'W3', x: 1, y: 6 },
      { id: 'W4', x: 5, y: 2 },
      { id: 'W5', x: 6, y: 7 },
      { id: 'W6', x: 8, y: 2 },
    ],
  },
  {
    title: 'Second Brick Horizon',
    difficulty: 'hard',
    base: base007,
    puzzleIndex: 6,
    walls: [
      { id: 'W2', x: 3, y: 5 },
      { id: 'W3', x: 5, y: 2 },
      { id: 'W4', x: 5, y: 8 },
      { id: 'W5', x: 7, y: 4 },
    ],
  },
  {
    title: 'Wide Brick Lens',
    difficulty: 'hard',
    base: base005,
    puzzleIndex: 4,
    walls: [
      { id: 'W2', x: 1, y: 4 },
      { id: 'W3', x: 5, y: 1 },
      { id: 'W4', x: 5, y: 7 },
      { id: 'W5', x: 7, y: 4 },
    ],
  },
  {
    title: 'Joined Brick Beam',
    difficulty: 'hard',
    base: base006,
    puzzleIndex: 5,
    walls: [
      { id: 'W2', x: 3, y: 5 },
      { id: 'W3', x: 7, y: 6 },
      { id: 'W4', x: 2, y: 8 },
      { id: 'W5', x: 6, y: 8 },
    ],
  },
  {
    title: 'Split Glass Alcove',
    difficulty: 'medium',
    base: base001,
    puzzleIndex: 0,
    walls: [
      { id: 'W2', x: 1, y: 4 },
      { id: 'W3', x: 3, y: 1 },
      { id: 'W4', x: 3, y: 7 },
      { id: 'W5', x: 6, y: 4 },
    ],
  },
  {
    title: 'Corridor Teeth',
    difficulty: 'medium',
    base: base001,
    puzzleIndex: 0,
    walls: [
      { id: 'W2', x: 2, y: 8 },
      { id: 'W3', x: 2, y: 3 },
      { id: 'W4', x: 6, y: 3 },
      { id: 'W5', x: 7, y: 7 },
    ],
  },
  {
    title: 'Zigzag Barricade',
    difficulty: 'medium',
    base: base007,
    puzzleIndex: 6,
    walls: [
      { id: 'W3', x: 2, y: 6 },
      { id: 'W4', x: 5, y: 7 },
      { id: 'W5', x: 6, y: 2 },
      { id: 'W6', x: 8, y: 6 },
    ],
  },
  {
    title: 'Relay Brickworks',
    difficulty: 'hard',
    base: base004,
    puzzleIndex: 3,
    walls: [
      { id: 'W2', x: 1, y: 4 },
      { id: 'W3', x: 3, y: 8 },
      { id: 'W4', x: 5, y: 4 },
      { id: 'W5', x: 7, y: 2 },
    ],
  },
  {
    title: 'Throat Barrens',
    difficulty: 'hard',
    base: base005,
    puzzleIndex: 4,
    walls: [
      { id: 'W2', x: 2, y: 2 },
      { id: 'W3', x: 2, y: 6 },
      { id: 'W4', x: 6, y: 2 },
      { id: 'W5', x: 6, y: 6 },
    ],
  },
  {
    title: 'South Join Flank',
    difficulty: 'hard',
    base: base006,
    puzzleIndex: 5,
    walls: [
      { id: 'W2', x: 1, y: 8 },
      { id: 'W3', x: 3, y: 3 },
      { id: 'W4', x: 7, y: 3 },
      { id: 'W5', x: 8, y: 6 },
    ],
  },
  {
    title: 'Double Hit Bastion',
    difficulty: 'hard',
    base: base007,
    puzzleIndex: 6,
    walls: [
      { id: 'W2', x: 2, y: 2 },
      { id: 'W3', x: 2, y: 8 },
      { id: 'W4', x: 6, y: 2 },
      { id: 'W5', x: 6, y: 8 },
      { id: 'W6', x: 8, y: 5 },
    ],
  },
  {
    title: 'Prism Side Street',
    difficulty: 'medium',
    base: base001,
    puzzleIndex: 0,
    walls: [
      { id: 'W2', x: 4, y: 0 },
      { id: 'W3', x: 4, y: 8 },
      { id: 'W4', x: 7, y: 1 },
      { id: 'W5', x: 7, y: 7 },
    ],
  },
  {
    title: 'False Brick Door',
    difficulty: 'medium',
    base: base001,
    puzzleIndex: 0,
    walls: [
      { id: 'W2', x: 0, y: 3 },
      { id: 'W3', x: 4, y: 8 },
      { id: 'W4', x: 7, y: 3 },
      { id: 'W5', x: 8, y: 8 },
    ],
  },
  {
    title: 'Crooked Gallery',
    difficulty: 'medium',
    base: base007,
    puzzleIndex: 6,
    walls: [
      { id: 'W3', x: 1, y: 2 },
      { id: 'W4', x: 5, y: 6 },
      { id: 'W5', x: 8, y: 7 },
      { id: 'W6', x: 9, y: 2 },
    ],
  },
  {
    title: 'Emitter Bastion',
    difficulty: 'hard',
    base: base004,
    puzzleIndex: 3,
    walls: [
      { id: 'W2', x: 4, y: 8 },
      { id: 'W3', x: 5, y: 6 },
      { id: 'W4', x: 7, y: 4 },
      { id: 'W5', x: 8, y: 2 },
    ],
  },
  {
    title: 'Lens Choir',
    difficulty: 'hard',
    base: base005,
    puzzleIndex: 4,
    walls: [
      { id: 'W2', x: 3, y: 1 },
      { id: 'W3', x: 3, y: 7 },
      { id: 'W4', x: 7, y: 1 },
      { id: 'W5', x: 7, y: 7 },
    ],
  },
  {
    title: 'Downspout Glass',
    difficulty: 'hard',
    base: base006,
    puzzleIndex: 5,
    walls: [
      { id: 'W2', x: 0, y: 6 },
      { id: 'W3', x: 4, y: 4 },
      { id: 'W4', x: 6, y: 4 },
      { id: 'W5', x: 8, y: 8 },
    ],
  },
  {
    title: 'Twin Wall Fan',
    difficulty: 'hard',
    base: base007,
    puzzleIndex: 6,
    walls: [
      { id: 'W2', x: 4, y: 4 },
      { id: 'W3', x: 5, y: 1 },
      { id: 'W4', x: 5, y: 7 },
      { id: 'W5', x: 8, y: 2 },
      { id: 'W6', x: 8, y: 8 },
    ],
  },
  {
    title: 'Amber Split',
    difficulty: 'medium',
    base: base001,
    puzzleIndex: 0,
    walls: [
      { id: 'W2', x: 2, y: 0 },
      { id: 'W3', x: 2, y: 8 },
      { id: 'W4', x: 5, y: 4 },
      { id: 'W5', x: 7, y: 4 },
    ],
  },
  {
    title: 'Long Brick Hall',
    difficulty: 'medium',
    base: base001,
    puzzleIndex: 0,
    walls: [
      { id: 'W2', x: 3, y: 3 },
      { id: 'W3', x: 4, y: 7 },
      { id: 'W4', x: 6, y: 8 },
      { id: 'W5', x: 9, y: 4 },
    ],
  },
  {
    title: 'Trapdoor Zigzag',
    difficulty: 'medium',
    base: base007,
    puzzleIndex: 6,
    walls: [
      { id: 'W3', x: 2, y: 2 },
      { id: 'W4', x: 4, y: 7 },
      { id: 'W5', x: 6, y: 6 },
      { id: 'W6', x: 8, y: 3 },
    ],
  },
  {
    title: 'Circuit Catwalk',
    difficulty: 'hard',
    base: base004,
    puzzleIndex: 3,
    walls: [
      { id: 'W2', x: 1, y: 6 },
      { id: 'W3', x: 3, y: 4 },
      { id: 'W4', x: 6, y: 8 },
      { id: 'W5', x: 8, y: 4 },
    ],
  },
  {
    title: 'Merged Arcade',
    difficulty: 'hard',
    base: base005,
    puzzleIndex: 4,
    walls: [
      { id: 'W2', x: 0, y: 2 },
      { id: 'W3', x: 4, y: 4 },
      { id: 'W4', x: 6, y: 0 },
      { id: 'W5', x: 9, y: 6 },
    ],
  },
  {
    title: 'South Glass Gate',
    difficulty: 'hard',
    base: base006,
    puzzleIndex: 5,
    walls: [
      { id: 'W2', x: 2, y: 3 },
      { id: 'W3', x: 3, y: 8 },
      { id: 'W4', x: 7, y: 8 },
      { id: 'W5', x: 8, y: 5 },
    ],
  },
];

const bundled = new Set(PUZZLES.map((puzzle) => layoutSignature(puzzle.board)));
const used = new Set(bundled);
const found: Template[] = [];

for (const [index, spec] of SPECS.entries()) {
  let lit: Template | null = null;
  if (spec.dx || spec.dy) {
    lit = shiftTemplate(
      spec.base,
      spec.title,
      spec.difficulty,
      spec.dx ?? 0,
      spec.dy ?? 0,
      spec.walls
    );
  } else {
    try {
      lit = boardToTemplate(spec.title, spec.difficulty, boardOf(spec.base), spec.walls);
    } catch (error) {
      console.error(
        `Lit build failed for ${spec.title}:`,
        error instanceof Error ? error.message : error
      );
      process.exit(1);
    }
  }
  if (!lit) {
    console.error(`No lit geometry: ${spec.title}`);
    process.exit(1);
  }

  const rand = mulberry32(0xb4a55 + index * 9973);
  let level = scrambleFromSolved(lit, rand, used);
  if (!level) {
    level = fromPublishedStart(spec.puzzleIndex, spec.title, spec.difficulty, spec.walls, used);
  }
  if (!level) {
    console.error(`Could not scramble: ${spec.title}`);
    process.exit(1);
  }
  const solution = shortestSolution(boardOf(level));
  const kinds = new Set(
    overlays(level.tiles).map((tile) => tile.type)
  );
  console.log(
    `${String(found.length + 1).padStart(2, '0')} ${level.title} — ${solution?.length ?? '?'} moves [${[...kinds].sort().join(', ')}]`
  );
  found.push(level);
}

if (found.length !== 30) {
  console.error(`Expected 30, got ${found.length}`);
  process.exit(1);
}

const packed = found.map(toPacked);
const file = `import type { Direction, MergerPart, MirrorMode, TileType } from './types.ts';

/**
 * Local only. This file is gitignored.
 * Paste these levels into the moderator menu “Queue upcoming puzzles”.
 * They are not part of the app bundle and are not published until their day.
 */

export type PackedLevel = {
  title: string;
  difficulty: 'medium' | 'hard';
  source: { x: number; y: number; direction: Direction };
  crystal: { x: number; y: number; requiredHits?: 1 | 2 };
  tiles: Array<{
    id: string;
    type: TileType;
    x: number;
    y: number;
    mirror?: MirrorMode;
    direction?: Direction;
    targetId?: string;
    groupId?: string;
    part?: MergerPart;
    requiredHits?: number;
  }>;
};

/**
 * Thirty lens machines — concave / convex glass, bricks, mergers, and relays.
 * Each start state needs the torch and a double-click on the shortest path.
 */
export const LEVEL_PACK: PackedLevel[] = ${JSON.stringify(packed, null, 2)};
`;

writeFileSync(new URL('../src/shared/levelPack.ts', import.meta.url), file);

const dayMs = 24 * 60 * 60 * 1000;
const start = new Date();
start.setUTCDate(start.getUTCDate() + 1);
start.setUTCHours(0, 5, 0, 0);

const levels = packed.map((level, index) => ({
  postAt: new Date(start.getTime() + index * dayMs).toISOString(),
  title: level.title,
  source: level.source,
  crystal: level.crystal,
  tiles: level.tiles,
}));

const outDir = new URL('../private-levels/', import.meta.url);
mkdirSync(outDir, { recursive: true });

const batchSize = 14;
let batches = 0;
for (let offset = 0; offset < levels.length; offset += batchSize) {
  batches += 1;
  writeFileSync(
    new URL(`queue-${batches}.json`, outDir),
    JSON.stringify(levels.slice(offset, offset + batchSize), null, 2)
  );
}
writeFileSync(new URL('queue-all.json', outDir), JSON.stringify(levels, null, 2));

console.log(
  `Wrote levelPack.ts and ${batches} queue files. First day ${levels[0]?.postAt ?? 'none'}.`
);
