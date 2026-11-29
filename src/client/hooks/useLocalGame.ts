import { useCallback, useEffect, useMemo, useState } from 'react';
import { traceBeam } from '../../shared/beamEngine';
import { MIN_SOLUTION_MOVES } from '../../shared/constants';
import type { ActivityItem, StatsUpdatedEvent } from '../../shared/events';
import type {
  GameCurrentResponse,
  GameErrorResponse,
  MoveSuccessResponse,
  PuzzleCatalogItem,
  PuzzleCatalogResponse,
} from '../../shared/gameApi';
import { describeParResult } from '../../shared/scoring';
import type { Board, MoveAction, PuzzleStatus, Tile } from '../../shared/types';
import { useGameRealtime } from './useGameRealtime';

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

async function fetchCurrentGame(): Promise<GameCurrentResponse> {
  const response = await fetch('/api/game/current');
  const data = (await response.json()) as GameCurrentResponse | GameErrorResponse;

  if (!response.ok || ('status' in data && data.status === 'error')) {
    const message =
      'status' in data && data.status === 'error'
        ? data.message
        : `HTTP ${response.status}`;
    throw new Error(message);
  }

  return data as GameCurrentResponse;
}

async function fetchCatalog(): Promise<PuzzleCatalogResponse> {
  const response = await fetch('/api/game/catalog');
  const data = (await response.json()) as
    | PuzzleCatalogResponse
    | GameErrorResponse;

  if (!response.ok || ('status' in data && data.status === 'error')) {
    const message =
      'status' in data && data.status === 'error'
        ? data.message
        : `HTTP ${response.status}`;
    throw new Error(message);
  }

  return data as PuzzleCatalogResponse;
}

async function postSelectPuzzle(
  definitionId: string
): Promise<GameCurrentResponse> {
  const response = await fetch('/api/game/select', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ definitionId }),
  });
  const data = (await response.json()) as
    | GameCurrentResponse
    | GameErrorResponse;

  if (!response.ok || ('status' in data && data.status === 'error')) {
    const message =
      'status' in data && data.status === 'error'
        ? data.message
        : `HTTP ${response.status}`;
    throw new Error(message);
  }

  return data as GameCurrentResponse;
}

export function useLocalGame() {
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<GameCurrentResponse | null>(null);
  const [board, setBoard] = useState<Board | null>(null);
  const [movesRemaining, setMovesRemaining] = useState(0);
  const [movesUsed, setMovesUsed] = useState(0);
  const [moveBudget, setMoveBudget] = useState(12);
  const [solveCount, setSolveCount] = useState(0);
  const [status, setStatus] = useState<PuzzleStatus>('active');
  const [lastAction, setLastAction] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [reloadToken, setReloadToken] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [personalBestMoves, setPersonalBestMoves] = useState<number | null>(
    null
  );
  const [personalBestTitle, setPersonalBestTitle] = useState<
    string | undefined
  >();
  const [totalSolves, setTotalSolves] = useState(0);
  const [isNewPersonalBest, setIsNewPersonalBest] = useState(false);
  const [catalog, setCatalog] = useState<PuzzleCatalogItem[]>([]);
  const [catalogDefinitionId, setCatalogDefinitionId] = useState<string | null>(
    null
  );
  const [selectingPuzzle, setSelectingPuzzle] = useState(false);

  const beam = useMemo(() => (board ? traceBeam(board) : null), [board]);

  const isToday = snapshot?.isToday ?? true;
  const canAct = isToday && status === 'active' && !submitting;
  const isWon = status === 'solved';
  const isExpired = !isWon && (status === 'expired' || !isToday);
  const isLocked = isWon || isExpired;
  const optimalMoves = snapshot?.minSolutionMoves ?? MIN_SOLUTION_MOVES;
  const parResult = isWon
    ? describeParResult(movesUsed, optimalMoves)
    : null;

  const applySnapshot = useCallback((game: GameCurrentResponse) => {
    setSnapshot(game);
    setBoard(cloneBoard(game.board));
    setMovesRemaining(game.movesRemaining);
    setMovesUsed(game.movesUsed);
    setMoveBudget(game.moveBudget);
    setSolveCount(game.solveCount);
    setStatus(game.status);
    setVersion(game.version);
    setActivity(game.recentActivity ?? []);
    setPersonalBestMoves(game.personalBestMoves);
    setPersonalBestTitle(game.personalBestTitle);
    setTotalSolves(game.totalSolves);
    setIsNewPersonalBest(
      game.status === 'solved' &&
        game.personalBestMoves != null &&
        game.movesUsed === game.personalBestMoves
    );
    setErrorMessage(null);
    setLoadState('ready');
  }, []);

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
        setCatalogDefinitionId(game.definitionId);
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

  useEffect(() => {
    let cancelled = false;

    void fetchCatalog()
      .then((result) => {
        if (cancelled) {
          return;
        }
        setCatalog(result.puzzles);
        if (result.currentDefinitionId) {
          setCatalogDefinitionId(result.currentDefinitionId);
        }
      })
      .catch((error: unknown) => {
        console.error('Failed to load puzzle catalog', error);
      });

    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  const refreshFromServer = useCallback(() => {
    setLoadState('loading');
    setErrorMessage(null);
    setReloadToken((token) => token + 1);
  }, []);

  const selectPuzzle = useCallback(
    async (definitionId: string) => {
      if (selectingPuzzle || definitionId === catalogDefinitionId) {
        return;
      }

      setSelectingPuzzle(true);
      setLastAction(`Loading ${definitionId}…`);

      try {
        const game = await postSelectPuzzle(definitionId);
        applySnapshot(game);
        setCatalogDefinitionId(game.definitionId);
        setLastAction(`Playtest · ${game.title}`);
      } catch (error) {
        console.error('Select puzzle failed', error);
        setLastAction(
          error instanceof Error ? error.message : 'Failed to select puzzle'
        );
      } finally {
        setSelectingPuzzle(false);
      }
    },
    [selectingPuzzle, catalogDefinitionId, applySnapshot]
  );

  const onStatsUpdate = useCallback((event: StatsUpdatedEvent) => {
    setSolveCount(event.solveCount);
  }, []);

  const { connected } = useGameRealtime({
    puzzleId: snapshot?.puzzleId ?? null,
    onStatsUpdate,
  });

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

        if (!response.ok || ('status' in data && data.status === 'error')) {
          const code =
            'status' in data && data.status === 'error' ? data.code : undefined;
          const message =
            'status' in data && data.status === 'error'
              ? data.message
              : `HTTP ${response.status}`;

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
        setBoard(cloneBoard(result.board));
        setMovesRemaining(result.movesRemaining);
        setMovesUsed(result.movesUsed);
        setMoveBudget(result.moveBudget);
        setSolveCount(result.solveCount);
        setStatus(result.status);
        setVersion(result.version);
        setActivity((prev) => [result.activity, ...prev].slice(0, 5));
        if (result.personalBestMoves !== undefined) {
          setPersonalBestMoves(result.personalBestMoves);
        }
        if (result.personalBestTitle) {
          setPersonalBestTitle(result.personalBestTitle);
        }
        if (result.totalSolves !== undefined) {
          setTotalSolves(result.totalSolves);
        }
        if (result.isNewPersonalBest !== undefined) {
          setIsNewPersonalBest(result.isNewPersonalBest);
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
        setLastAction(
          result.status === 'solved'
            ? result.isNewPersonalBest
              ? `Crystal lit · new best · ${result.movesUsed} moves`
              : `Crystal lit · ${result.movesUsed} moves`
            : turned
        );
      } catch (error) {
        console.error('Move failed', error);
        setLastAction(
          error instanceof Error ? error.message : 'Move failed'
        );
      } finally {
        setSubmitting(false);
      }
    },
    [board, snapshot, canAct, status, version, silentRefresh]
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
    movesRemaining,
    movesUsed,
    moveBudget,
    solveCount,
    lastAction,
    status,
    version,
    submitting,
    activity,
    realtimeConnected: connected,
    canAct,
    isWon,
    isExpired,
    isLocked,
    isToday,
    timezone: snapshot?.timezone ?? 'UTC',
    resetAt: snapshot?.resetAt ?? '',
    nextDayKey: snapshot?.nextDayKey ?? '',
    tomorrowTease: snapshot?.tomorrowTease ?? '',
    previousTitle: snapshot?.previousTitle,
    personalBestMoves,
    personalBestTitle,
    totalSolves,
    isNewPersonalBest,
    crystalHits: beam?.crystalHits ?? 0,
    crystalRequired: beam?.crystalRequired ?? 1,
    parResult,
    catalog,
    catalogDefinitionId,
    selectingPuzzle,
    applyTileAction,
    selectPuzzle,
    refreshFromServer,
  } as const;
}
