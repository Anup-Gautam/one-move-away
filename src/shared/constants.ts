/** Launch board size for daily machines. */
export const BOARD_WIDTH = 10;
export const BOARD_HEIGHT = 10;
export const BOARD_CELL_COUNT = BOARD_WIDTH * BOARD_HEIGHT;

/**
 * Longest par published for a daily. Playing is not capped at this number.
 */
export const DAILY_MOVE_BUDGET = 12;

/**
 * Shortest solution from the published starting board should be at least
 * this many moves so the 10×10 machines stay challenging.
 */
export const MIN_SOLUTION_MOVES = 8;

export const DIRECTIONS = ['N', 'E', 'S', 'W'] as const;

export const MIRROR_MODES = ['left', 'right', 'through', 'back'] as const;

/** @deprecated Use DAILY_MOVE_BUDGET — kept briefly for any stray imports. */
export const MOVES_PER_PLAYER = DAILY_MOVE_BUDGET;

/** @deprecated Use DAILY_MOVE_BUDGET. */
export const LOCAL_PRACTICE_MOVES = DAILY_MOVE_BUDGET;
