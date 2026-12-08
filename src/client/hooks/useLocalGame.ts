import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  playBrickClank,
  playCrystalClink,
  playLaserZoop,
  playMirrorSwoop,
} from '../audio/sfx';
import { traceBeam } from '../../shared/beamEngine';
import { MIN_SOLUTION_MOVES } from '../../shared/constants';
import type {
  GameCurrentResponse,
  GameErrorResponse,
  MoveSuccessResponse,
} from '../../shared/gameApi';
import type { Board, MoveAction, PuzzleStatus, Tile } from '../../shared/types';

function actionForTile(tile: Tile): MoveAction | null {
  if (tile.type === 'mirror') {
    return { type: 'ROTATE_MIRROR', tileId: tile.id };
  }
  if (tile.type === 'source') {
    return { type: 'ROTATE_SOURCE', tileId: tile.id };
  }
  return null;
}

const MIRROR_LABEL: Record<string, string> = {
  left: 'turn left',
  right: 'turn right',
  through: 'pass through',
  back: 'bounce back',
};

function cloneBoard(next: Board): Board {
  return {
    ...next,
    tiles: next.tiles.map((tile) => ({ ...tile })),
  };
}

function newRequestId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return '00000000-0000-4000-8000-000000000000'.replace(/0/g, () =>
    Math.floor(Math.random() * 16).toString(16)
  );
}

type LoadState = 'loading' | 'ready' | 'error';

function isGameError(data: unknown): data is GameErrorResponse {
  return Boolean(
    data &&
      typeof data === 'object' &&
      'status' in data &&
      (data as { status?: string }).status === 'error'
  );
}

function errorMessageFromResponse(
  response: Response,
  data: GameCurrentResponse | MoveSuccessResponse | GameErrorResponse
): string {
  if (isGameError(data) && data.status === 'error') {
    return data.message;
  }
  return `HTTP ${response.status}`;
}

async function fetchCurrentGame(): Promise<GameCurrentResponse> {
  const response = await fetch('/api/game/current');
  const data = (await response.json()) as GameCurrentResponse | GameErrorResponse;

  if (!response.ok || isGameError(data)) {
    throw new Error(errorMessageFromResponse(response, data));
  }

  return data as GameCurrentResponse;
}

export function useLocalGame() {
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<GameCurrentResponse | null>(null);
  const [board, setBoard] = useState<Board | null>(null);
  const [movesUsed, setMovesUsed] = useState(0);
  const [status, setStatus] = useState<PuzzleStatus>('active');
  const [lastAction, setLastAction] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [reloadToken, setReloadToken] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [isNewPersonalBest, setIsNewPersonalBest] = useState(false);
  const [currentStreak, setCurrentStreak] = useState(0);
  const [longestStreak, setLongestStreak] = useState(0);

  const beam = useMemo(() => (board ? traceBeam(board) : null), [board]);
  const beamSfxReady = useRef(false);
  const lastBeamKey = useRef<string | null>(null);

  const isToday = snapshot?.isToday ?? true;
  const canAct = isToday && status === 'active' && !submitting;
  const isWon = status === 'solved';
  const isExpired = !isWon && (status === 'expired' || !isToday);
  const isLocked = isWon || isExpired;
  const optimalMoves = snapshot?.minSolutionMoves ?? MIN_SOLUTION_MOVES;

  const applySnapshot = useCallback((game: GameCurrentResponse) => {
    setSnapshot(game);
    setBoard(cloneBoard(game.board));
    setMovesUsed(game.movesUsed);
    setStatus(game.status);
    setVersion(game.version);
    setIsNewPersonalBest(
      game.status === 'solved' &&
        game.personalBestMoves != null &&
        game.movesUsed === game.personalBestMoves
    );
    setCurrentStreak(game.currentStreak ?? 0);
    setLongestStreak(game.longestStreak ?? 0);
    setErrorMessage(null);
    setLoadState('ready');
  }, []);

  const applyMoveResult = useCallback(
    (tile: Tile, result: MoveSuccessResponse) => {
      setBoard(cloneBoard(result.board));
      setMovesUsed(result.movesUsed);
      setStatus(result.status);
      setVersion(result.version);
      if (result.isNewPersonalBest !== undefined) {
        setIsNewPersonalBest(result.isNewPersonalBest);
      }
      if (result.currentStreak !== undefined) {
        setCurrentStreak(result.currentStreak);
      }
      if (result.longestStreak !== undefined) {
        setLongestStreak(result.longestStreak);
      }
      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              board: result.board,
              version: result.version,
              movesRemaining: result.movesRemaining,
              movesUsed: result.movesUsed,
              moveBudget: result.moveBudget,
              status: result.status,
              totalMoves: result.totalMoves,
              solveCount: result.solveCount,
              recentActivity: [result.activity, ...prev.recentActivity].slice(
                0,
                5
              ),
              personalBestMoves:
                result.personalBestMoves ?? prev.personalBestMoves,
              totalSolves: result.totalSolves ?? prev.totalSolves,
              currentStreak: result.currentStreak ?? prev.currentStreak,
              longestStreak: result.longestStreak ?? prev.longestStreak,
              ...(result.personalBestTitle
                ? { personalBestTitle: result.personalBestTitle }
                : {}),
              ...(result.solvedAt ? { solvedAt: result.solvedAt } : {}),
            }
          : prev
      );
      const updated = result.board.tiles.find((entry) => entry.id === tile.id);
      const turned =
        updated?.type === 'source'
          ? `Torch facing ${updated.direction ?? '?'}`
          : updated?.type === 'mirror'
            ? `${updated.id} · ${MIRROR_LABEL[updated.mirror ?? ''] ?? updated.mirror}`
            : `Turned ${tile.id}`;
        const streakNote =
          result.status === 'solved' && (result.currentStreak ?? 0) > 0
            ? ` · ${result.currentStreak}-day streak`
            : '';
        setLastAction(
          result.status === 'solved'
            ? result.isNewPersonalBest
              ? `Crystal lit · new best · ${result.movesUsed} moves${streakNote}`
              : `Crystal lit · ${result.movesUsed} moves${streakNote}`
            : turned
        );
    },
    []
  );

  const silentRefresh = useCallback(async () => {
    try {
      const game = await fetchCurrentGame();
      applySnapshot(game);
    } catch (error) {
      console.error('Silent refresh failed', error);
    }
  }, [applySnapshot]);

  useEffect(() => {
    let cancelled = false;

    void fetchCurrentGame()
      .then((game) => {
        if (cancelled) {
          return;
        }
        applySnapshot(game);
        setLastAction(null);
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        console.error('Failed to load game snapshot', error);
        setErrorMessage(
          error instanceof Error ? error.message : 'Failed to load game'
        );
        setLoadState('error');
      });

    return () => {
      cancelled = true;
    };
  }, [reloadToken, applySnapshot]);

  const refreshFromServer = useCallback(() => {
    setLoadState('loading');
    setErrorMessage(null);
    setReloadToken((token) => token + 1);
  }, []);

  useEffect(() => {
    beamSfxReady.current = false;
    lastBeamKey.current = null;
  }, [snapshot?.puzzleId]);

  useEffect(() => {
    if (!beam) {
      return;
    }

    const key = [
      beam.hitCrystal ? '1' : '0',
      beam.crystalHits,
      beam.paths
        .map(
          (path) =>
            `${path.originId}:${path.terminatedBy}:${path.segments.length}`
        )
        .join('|'),
    ].join('/');

    if (!beamSfxReady.current) {
      beamSfxReady.current = true;
      lastBeamKey.current = key;
      return;
    }

    if (lastBeamKey.current === key) {
      return;
    }
    lastBeamKey.current = key;

    const growing = beam.paths.filter((path) => path.segments.length > 0);
    playLaserZoop(growing.length);

    const wallHit = beam.paths.some((path) => path.terminatedBy === 'wall');
    if (wallHit) {
      const longest = Math.max(
        ...beam.paths.map((path) => path.segments.length),
        1
      );
      playBrickClank(0.08 + Math.min(longest, 8) * 0.02);
    }

    if (beam.hitCrystal) {
      playCrystalClink(0.18);
    }
  }, [beam]);

  const applyTileAction = useCallback(
    async (tileId: string) => {
      // Win or archive lock — ignore further taps on a sealed board.
      if (!board || !snapshot || !canAct || status !== 'active') {
        return;
      }

      const tile = board.tiles.find((entry) => entry.id === tileId);
      if (!tile) {
        return;
      }

      const action = actionForTile(tile);
      if (!action) {
        return;
      }

      if (action.type === 'ROTATE_MIRROR' || action.type === 'ROTATE_SOURCE') {
        playMirrorSwoop();
      }

      setSubmitting(true);
      setLastAction(`Submitting ${tile.id}…`);

      try {
        const response = await fetch(`/api/game/${snapshot.puzzleId}/move`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            requestId: newRequestId(),
            expectedVersion: version,
            action,
          }),
        });

        const data = (await response.json()) as
          | MoveSuccessResponse
          | GameErrorResponse;

        if (!response.ok || isGameError(data)) {
          const code = isGameError(data) ? data.code : undefined;
          const message = errorMessageFromResponse(response, data);

          if (
            code === 'VERSION_CONFLICT' ||
            code === 'CONFLICT_RETRY' ||
            response.status === 409
          ) {
            setLastAction('Run changed — syncing your board');
            void silentRefresh();
            return;
          }

          if (code === 'PUZZLE_COMPLETE') {
            void silentRefresh();
            return;
          }

          if (code === 'PUZZLE_EXPIRED') {
            setLastAction('Day rolled over — loading today’s puzzle');
            void silentRefresh();
            return;
          }

          setLastAction(message);
          return;
        }

        const result = data as MoveSuccessResponse;
        applyMoveResult(tile, result);
      } catch (error) {
        console.error('Move failed', error);
        setLastAction(
          error instanceof Error ? error.message : 'Move failed'
        );
      } finally {
        setSubmitting(false);
      }
    },
    [board, snapshot, canAct, status, version, silentRefresh, applyMoveResult]
  );

  const puzzleMeta = {
    id: snapshot?.definitionId ?? 'loading',
    title: snapshot?.title ?? 'Loading puzzle…',
    dayKey: snapshot?.dayKey ?? '',
    minSolutionMoves: optimalMoves,
  };

  return {
    loadState,
    errorMessage,
    puzzle: puzzleMeta,
    puzzleId: snapshot?.puzzleId ?? null,
    board,
    beam,
    movesUsed,
    lastAction,
    submitting,
    canAct,
    isWon,
    isExpired,
    isLocked,
    timezone: snapshot?.timezone ?? 'UTC',
    resetAt: snapshot?.resetAt ?? '',
    isNewPersonalBest,
    currentStreak,
    longestStreak,
    crystalHits: beam?.crystalHits ?? 0,
    crystalRequired: beam?.crystalRequired ?? 1,
    applyTileAction,
    refreshFromServer,
  } as const;
}
