import './index.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { GameBoard } from './components/GameBoard';
import { PuzzlePicker } from './components/PuzzlePicker';
import { ResultBanner } from './components/ResultBanner';
import { StatusBar } from './components/StatusBar';
import { TomorrowTease } from './components/TomorrowTease';
import { useLocalGame } from './hooks/useLocalGame';

export const App = () => {
  const game = useLocalGame();

  if (game.loadState === 'loading') {
    return (
      <div className="oma-app">
        <div className="oma-shell">
          <div className="oma-loading">
            <div className="oma-loading-pulse" aria-hidden="true" />
            <p className="oma-hint">Loading today’s puzzle…</p>
          </div>
        </div>
      </div>
    );
  }

  if (game.loadState === 'error' || !game.board || !game.beam) {
    return (
      <div className="oma-app">
        <div className="oma-shell">
          <section className="oma-banner oma-banner--neutral">
            <h2 className="oma-title" style={{ fontSize: '1.15rem' }}>
              Machine offline
            </h2>
            <p>{game.errorMessage ?? 'Unknown error'}</p>
            <div className="oma-controls-actions">
              <button
                type="button"
                className="oma-btn oma-btn--primary"
                onClick={() => void game.refreshFromServer()}
              >
                Retry
              </button>
            </div>
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className="oma-app">
      <div className="oma-shell">
        <StatusBar
          title={game.puzzle.title}
          dayKey={game.puzzle.dayKey}
          optimalMoves={game.puzzle.minSolutionMoves}
          movesUsed={game.movesUsed}
        />

        <div className={`oma-board-wrap${game.isLocked ? ' is-locked' : ''}`}>
          <GameBoard
            board={game.board}
            beam={game.beam}
            interactive={game.canAct}
            onActivateTile={(tileId) => {
              void game.applyTileAction(tileId);
            }}
          />
        </div>

        {game.crystalRequired > 1 && !game.isWon ? (
          <p className="oma-charge" aria-live="polite">
            {game.crystalHits}/{game.crystalRequired}
          </p>
        ) : null}

        {game.lastAction && !game.isLocked ? (
          <p className="oma-hint" aria-live="polite">
            {game.submitting ? '…' : game.lastAction}
          </p>
        ) : null}

        {game.catalog.length > 0 ? (
          <PuzzlePicker
            puzzles={game.catalog}
            currentDefinitionId={game.catalogDefinitionId}
            busy={game.selectingPuzzle || game.submitting}
            onSelect={(definitionId) => {
              void game.selectPuzzle(definitionId);
            }}
          />
        ) : null}

        {game.isExpired ? (
          <ResultBanner
            kind="expired"
            movesUsed={game.movesUsed}
            optimalMoves={game.puzzle.minSolutionMoves}
            resultLabel="Archived"
            onRefresh={() => void game.refreshFromServer()}
          />
        ) : null}

        {game.isLocked && game.resetAt ? (
          <TomorrowTease resetAt={game.resetAt} timezone={game.timezone} />
        ) : null}
      </div>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
