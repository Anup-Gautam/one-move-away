import {
  createMinimalBoard,
  replaceTiles,
  validateBoard,
} from './board.ts';
import { DAILY_MOVE_BUDGET, MIN_SOLUTION_MOVES } from './constants.ts';
import {
  countOptimalSolutions,
  isSolved,
  shortestSolution,
} from './solver.ts';
import { LEVEL_PACK } from './levelPack.ts';
import type { Board, Direction, Tile } from './types.ts';

export type PuzzleDefinition = {
  id: string;
  title: string;
  difficulty: 'easy' | 'medium' | 'hard';
  board: Board;
  /** Shortest path length — soft optimal target; any crystal hit wins. */
  minSolutionMoves: number;
  /** Distinct solved boards at the optimal length (multi-path when ≥ 2). */
  optimalRoutes: number;
};

function buildPuzzleBoard(
  source: { x: number; y: number; direction: Direction },
  crystal: { x: number; y: number },
  overlays: Tile[]
): Board {
  return replaceTiles(createMinimalBoard({ source, crystal }), overlays);
}

/**
 * 001 — concave lens, both rays must hit the crystal.
 * The torch starts pointed away. One south mirror is already correct.
 */
const puzzle001Board = buildPuzzleBoard(
  { x: 0, y: 4, direction: 'N' },
  { x: 8, y: 4 },
  [
    { id: 'crystal', type: 'crystal', x: 8, y: 4, requiredHits: 2 },
    { id: 'CV', type: 'concave', x: 2, y: 4, direction: 'E' },
    { id: 'N1', type: 'mirror', x: 5, y: 1, mirror: 'left' },
    { id: 'N2', type: 'mirror', x: 8, y: 1, mirror: 'through' },
    { id: 'S1', type: 'mirror', x: 5, y: 7, mirror: 'right' },
    { id: 'S2', type: 'mirror', x: 8, y: 7, mirror: 'left' },
    { id: 'W1', type: 'wall', x: 0, y: 1 },
  ]
);

/**
 * 002 — one mirror on the real path has to be set to pass-through.
 * The torch starts facing a wall.
 */
const puzzle002Board = buildPuzzleBoard(
  { x: 0, y: 8, direction: 'N' },
  { x: 9, y: 7 },
  [
    { id: 'M1', type: 'mirror', x: 1, y: 8, mirror: 'through' },
    { id: 'M2', type: 'mirror', x: 1, y: 3, mirror: 'back' },
    { id: 'M3', type: 'mirror', x: 5, y: 3, mirror: 'left' },
    { id: 'M4', type: 'mirror', x: 8, y: 3, mirror: 'left' },
    { id: 'M5', type: 'mirror', x: 8, y: 7, mirror: 'right' },
    { id: 'W1', type: 'wall', x: 0, y: 4 },
  ]
);

/**
 * 003 — the torch needs three turns before the east corridor even starts.
 */
const puzzle003Board = buildPuzzleBoard(
  { x: 0, y: 6, direction: 'S' },
  { x: 9, y: 7 },
  [
    { id: 'M1', type: 'mirror', x: 3, y: 6, mirror: 'through' },
    { id: 'M2', type: 'mirror', x: 3, y: 2, mirror: 'left' },
    { id: 'M3', type: 'mirror', x: 7, y: 2, mirror: 'back' },
    { id: 'M4', type: 'mirror', x: 7, y: 7, mirror: 'right' },
    { id: 'TRAP', type: 'mirror', x: 0, y: 8, mirror: 'through' },
    { id: 'W1', type: 'wall', x: 4, y: 6 },
    { id: 'W2', type: 'wall', x: 0, y: 9 },
  ]
);

/**
 * 004 — a staircase into a circuit. The relay torch finishes the crystal.
 * M3 already aims the right way.
 */
const puzzle004Board = buildPuzzleBoard(
  { x: 0, y: 8, direction: 'N' },
  { x: 9, y: 6 },
  [
    { id: 'M1', type: 'mirror', x: 2, y: 8, mirror: 'through' },
    { id: 'M2', type: 'mirror', x: 2, y: 4, mirror: 'back' },
    { id: 'M3', type: 'mirror', x: 6, y: 4, mirror: 'right' },
    { id: 'C1', type: 'circuit', x: 6, y: 7, targetId: 'EM1' },
    { id: 'EM1', type: 'emitter', x: 0, y: 2, direction: 'E' },
    { id: 'M4', type: 'mirror', x: 3, y: 2, mirror: 'through' },
    { id: 'M5', type: 'mirror', x: 3, y: 6, mirror: 'right' },
    { id: 'W1', type: 'wall', x: 0, y: 5 },
  ]
);

/**
 * 005 — concave split into a 3-tile lens. The lens fires only after both wings are lit.
 */
const puzzle005Board = buildPuzzleBoard(
  { x: 0, y: 1, direction: 'E' },
  { x: 9, y: 4 },
  [
    { id: 'M0', type: 'mirror', x: 0, y: 4, mirror: 'through' },
    { id: 'CV', type: 'concave', x: 3, y: 4, direction: 'E' },
    { id: 'N1', type: 'mirror', x: 5, y: 2, mirror: 'left' },
    { id: 'N2', type: 'mirror', x: 8, y: 2, mirror: 'back' },
    { id: 'S1', type: 'mirror', x: 5, y: 6, mirror: 'right' },
    { id: 'S2', type: 'mirror', x: 8, y: 6, mirror: 'through' },
    { id: 'A', type: 'merger', x: 8, y: 3, direction: 'E', groupId: 'MG', part: 'a' },
    { id: 'C', type: 'merger', x: 8, y: 4, direction: 'E', groupId: 'MG', part: 'core' },
    { id: 'B', type: 'merger', x: 8, y: 5, direction: 'E', groupId: 'MG', part: 'b' },
    { id: 'W1', type: 'wall', x: 4, y: 1 },
  ]
);

/**
 * 006 — the same wide lens, turned so the joined beam leaves downward.
 */
const puzzle006Board = buildPuzzleBoard(
  { x: 0, y: 8, direction: 'S' },
  { x: 5, y: 9 },
  [
    { id: 'M0', type: 'mirror', x: 0, y: 5, mirror: 'through' },
    { id: 'CV', type: 'concave', x: 2, y: 5, direction: 'E' },
    { id: 'SE', type: 'mirror', x: 3, y: 6, mirror: 'right' },
    { id: 'NE1', type: 'mirror', x: 4, y: 3, mirror: 'back' },
    { id: 'NE2', type: 'mirror', x: 6, y: 3, mirror: 'left' },
    { id: 'A', type: 'merger', x: 4, y: 6, direction: 'S', groupId: 'MG', part: 'a' },
    { id: 'C', type: 'merger', x: 5, y: 6, direction: 'S', groupId: 'MG', part: 'core' },
    { id: 'B', type: 'merger', x: 6, y: 6, direction: 'S', groupId: 'MG', part: 'b' },
    { id: 'W1', type: 'wall', x: 4, y: 8 },
  ]
);

/**
 * 007 — both angled beams hit the crystal. N1 has to be opened to pass-through.
 * S2 is already aimed correctly.
 */
const puzzle007Board = buildPuzzleBoard(
  { x: 0, y: 5, direction: 'N' },
  { x: 9, y: 4 },
  [
    { id: 'crystal', type: 'crystal', x: 9, y: 4, requiredHits: 2 },
    { id: 'CV', type: 'concave', x: 1, y: 5, direction: 'E' },
    { id: 'N1', type: 'mirror', x: 4, y: 2, mirror: 'left' },
    { id: 'N2', type: 'mirror', x: 6, y: 0, mirror: 'through' },
    { id: 'N3', type: 'mirror', x: 9, y: 0, mirror: 'back' },
    { id: 'S1', type: 'mirror', x: 4, y: 8, mirror: 'right' },
    { id: 'S2', type: 'mirror', x: 9, y: 8, mirror: 'left' },
    { id: 'W1', type: 'wall', x: 0, y: 2 },
  ]
);

function assertPublishable(
  puzzle: Omit<PuzzleDefinition, 'minSolutionMoves' | 'optimalRoutes'>
): PuzzleDefinition {
  const validation = validateBoard(puzzle.board);
  if (!validation.ok) {
    throw new Error(
      `Puzzle ${puzzle.id} failed validation: ${validation.issues
        .map((issue) => issue.message)
        .join('; ')}`
    );
  }

  if (isSolved(puzzle.board)) {
    throw new Error(`Puzzle ${puzzle.id} must start unsolved`);
  }

  const solution = shortestSolution(puzzle.board);
  if (!solution) {
    throw new Error(`Puzzle ${puzzle.id} has no solution`);
  }

  if (solution.length < MIN_SOLUTION_MOVES) {
    throw new Error(
      `Puzzle ${puzzle.id} shortest solution is ${solution.length}, need >= ${MIN_SOLUTION_MOVES}`
    );
  }

  if (solution.length > DAILY_MOVE_BUDGET) {
    throw new Error(
      `Puzzle ${puzzle.id} shortest solution is ${solution.length}, exceeds budget ${DAILY_MOVE_BUDGET}`
    );
  }

  const routes = countOptimalSolutions(puzzle.board);
  if (!routes) {
    throw new Error(`Puzzle ${puzzle.id} route census failed`);
  }

  return {
    ...puzzle,
    minSolutionMoves: solution.length,
    optimalRoutes: routes.count,
  };
}

export const PUZZLES: PuzzleDefinition[] = [
  assertPublishable({
    id: 'puzzle-001',
    title: 'Split Glass',
    difficulty: 'medium',
    board: puzzle001Board,
  }),
  assertPublishable({
    id: 'puzzle-002',
    title: 'Open Corridor',
    difficulty: 'medium',
    board: puzzle002Board,
  }),
  assertPublishable({
    id: 'puzzle-003',
    title: 'The Brass Zigzag',
    difficulty: 'medium',
    board: puzzle003Board,
  }),
  assertPublishable({
    id: 'puzzle-004',
    title: 'Relay Bend',
    difficulty: 'hard',
    board: puzzle004Board,
  }),
  assertPublishable({
    id: 'puzzle-005',
    title: 'Wide Lens',
    difficulty: 'hard',
    board: puzzle005Board,
  }),
  assertPublishable({
    id: 'puzzle-006',
    title: 'Joined Beam',
    difficulty: 'hard',
    board: puzzle006Board,
  }),
  assertPublishable({
    id: 'puzzle-007',
    title: 'Second Horizon',
    difficulty: 'hard',
    board: puzzle007Board,
  }),
  ...LEVEL_PACK.map((level, index) =>
    assertPublishable({
      id: `puzzle-${String(index + 8).padStart(3, '0')}`,
      title: level.title,
      difficulty: level.difficulty,
      board: buildPuzzleBoard(level.source, level.crystal, level.tiles),
    })
  ),
];

export function getPuzzleById(id: string): PuzzleDefinition | undefined {
  return PUZZLES.find((puzzle) => puzzle.id === id);
}
