export type Direction = 'N' | 'E' | 'S' | 'W';

export type TileType =
  | 'empty'
  | 'wall'
  | 'source'
  | 'mirror'
  | 'concave'
  | 'convex'
  | 'merger'
  | 'circuit'
  | 'emitter'
  | 'crystal';

/**
 * What a mirror does to the beam that hits it.
 * left / right turn the beam, through lets it pass, back reverses it.
 */
export type MirrorMode = 'left' | 'right' | 'through' | 'back';

/** One cell of a 3-tile lens that joins two beams into one. */
export type MergerPart = 'a' | 'core' | 'b';

export type Tile = {
  id: string;
  type: TileType;
  x: number;
  y: number;
  /** Emission direction for the torch, relay emitters, and merger output. */
  direction?: Direction;
  /** How this mirror treats an incoming beam. */
  mirror?: MirrorMode;
  /** Emitter tile id powered when a beam touches this circuit. */
  targetId?: string;
  /** Shared id for the three cells of one merger lens. */
  groupId?: string;
  /** Which cell of a merger lens this tile is. */
  part?: MergerPart;
  /** How many separate beams must reach this crystal. Defaults to 1. */
  requiredHits?: number;
};

export type Board = {
  width: number;
  height: number;
  tiles: Tile[];
};

export type Position = {
  x: number;
  y: number;
};

export type BeamSegment = {
  from: Position;
  to: Position;
};

export type BeamTermination =
  | 'crystal'
  | 'wall'
  | 'circuit'
  | 'emitter'
  | 'convex'
  | 'concave'
  | 'merger'
  | 'split'
  | 'boundary'
  | 'loop';

/** One laser, from a torch or from a powered relay emitter. */
export type BeamPath = {
  originId: string;
  segments: BeamSegment[];
  terminatedBy: BeamTermination;
  hitCrystal: boolean;
};

export type BeamResult = {
  /** All lasers, in firing order. Drawn separately so relays don't connect. */
  paths: BeamPath[];
  /** Flattened segments, kept for callers that only need the geometry. */
  segments: BeamSegment[];
  hitCrystal: boolean;
  terminatedBy: BeamTermination;
  /** Circuits the beam is touching right now. */
  poweredCircuitIds: string[];
  /** Emitters those circuits have switched on. */
  poweredEmitterIds: string[];
  /** Merger lenses that have received two beams and fired. */
  poweredMergerIds: string[];
  /** Distinct lasers that currently reach the crystal. */
  crystalHits: number;
  /** Hits required to fully light the crystal. */
  crystalRequired: number;
};

export type MoveAction =
  | {
      type: 'ROTATE_MIRROR';
      tileId: string;
    }
  | {
      type: 'ROTATE_SOURCE';
      tileId: string;
    };

export type PuzzleStatus = 'active' | 'solved' | 'expired';

/** Client-facing snapshot of today's puzzle + the current user's solo run. */
export type GameSnapshot = {
  puzzleId: string;
  dayKey: string;
  version: number;
  board: Board;
  status: PuzzleStatus;
  movesRemaining: number;
  movesUsed: number;
  moveBudget: number;
  totalMoves: number;
  solveCount: number;
  /** Present when this player has already lit the crystal. */
  solvedAt?: string;
  /** True when this snapshot is the live UTC daily (not an archive). */
  isToday: boolean;
  /** IANA-style label for the daily boundary (UTC). */
  timezone: string;
  /** ISO timestamp of the next UTC midnight rollover. */
  resetAt: string;
  /** YYYY-MM-DD of the upcoming daily. */
  nextDayKey: string;
  /** Human tease line for the next machine. */
  tomorrowTease: string;
  /** Title of the archived previous daily, if any. */
  previousTitle?: string;
  /** Lowest solve length this account has ever logged (null if none). */
  personalBestMoves: number | null;
  /** Puzzle title for the personal-best solve, if known. */
  personalBestTitle?: string;
  /** Lifetime crystal lights for this account. */
  totalSolves: number;
  /** Consecutive UTC days lit that are still live (0 if broken). */
  currentStreak: number;
  /** Highest streak this account has reached. */
  longestStreak: number;
};

export type BoardValidationIssue = {
  code:
    | 'INVALID_SIZE'
    | 'WRONG_TILE_COUNT'
    | 'DUPLICATE_ID'
    | 'DUPLICATE_COORDINATE'
    | 'OUT_OF_BOUNDS'
    | 'MISSING_SOURCE'
    | 'MULTIPLE_SOURCES'
    | 'MISSING_CRYSTAL'
    | 'MULTIPLE_CRYSTALS'
    | 'INVALID_SOURCE'
    | 'INVALID_MIRROR'
    | 'INVALID_CIRCUIT'
    | 'INVALID_EMITTER'
    | 'INVALID_LENS'
    | 'INVALID_MERGER'
    | 'INVALID_CRYSTAL';
  message: string;
};

export type BoardValidationResult =
  | { ok: true }
  | { ok: false; issues: BoardValidationIssue[] };
