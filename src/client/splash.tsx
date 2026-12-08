import './index.css';

import { requestExpandedMode } from '@devvit/web/client';
import spriteCrystalLit from './assets/sprites/crystal-lit.png';
import spriteCrystal from './assets/sprites/crystal.png';
import spriteSource from './assets/sprites/source.png';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type {
  GameCurrentResponse,
  GameErrorResponse,
} from '../shared/gameApi';
import type { LeaderboardResponse } from '../shared/leaderboard';
import { installGlobalUiSfx } from './audio/sfx';
import { HowToPlay } from './components/HowToPlay';

installGlobalUiSfx();

type SplashMeta = {
  title: string;
  dayKey: string;
  optimalMoves: number;
  solved: boolean;
  tomorrowTease: string;
  timezone: string;
  personalBestMoves: number | null;
  totalSolves: number;
  movesUsed: number;
  currentStreak: number;
  longestStreak: number;
};

async function fetchSplashMeta(): Promise<SplashMeta | null> {
  try {
    const response = await fetch('/api/game/current');
    const data = (await response.json()) as
      | GameCurrentResponse
      | GameErrorResponse;
    if (!response.ok || ('status' in data && data.status === 'error')) {
      return null;
    }
    const game = data as GameCurrentResponse;
    return {
      title: game.title,
      dayKey: game.dayKey,
      optimalMoves: game.minSolutionMoves,
      solved: game.status === 'solved',
      tomorrowTease: game.tomorrowTease,
      timezone: game.timezone,
      personalBestMoves: game.personalBestMoves,
      totalSolves: game.totalSolves,
      movesUsed: game.movesUsed,
      currentStreak: game.currentStreak ?? 0,
      longestStreak: game.longestStreak ?? 0,
    };
  } catch {
    return null;
  }
}

function formatElapsed(elapsedMs: number): string {
  const totalSeconds = Math.max(0, Math.round(elapsedMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes <= 0) {
    return `${seconds}s`;
  }
  return `${minutes}m ${seconds}s`;
}

export const Splash = () => {
  const [meta, setMeta] = useState<SplashMeta | null>(null);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [howToOpen, setHowToOpen] = useState(false);
  const [leaderboard, setLeaderboard] = useState<LeaderboardResponse | null>(
    null
  );
  const [leaderboardError, setLeaderboardError] = useState<string | null>(null);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetchSplashMeta().then((next) => {
      if (!cancelled) {
        setMeta(next);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const closeLeaderboard = () => {
    setLeaderboardOpen(false);
  };

  const openLeaderboard = () => {
    setLeaderboardOpen(true);
    setHowToOpen(false);
    setLeaderboardLoading(true);
    setLeaderboardError(null);
    void fetch('/api/game/leaderboard')
      .then(async (response) => {
        const data = (await response.json()) as
          | LeaderboardResponse
          | GameErrorResponse;
        if (!response.ok || !('entries' in data)) {
          const message =
            'status' in data && data.status === 'error'
              ? data.message
              : 'Could not load the leaderboard';
          setLeaderboardError(message);
          setLeaderboard(null);
          return;
        }
        setLeaderboard(data);
      })
      .catch(() => {
        setLeaderboardError('Could not load the leaderboard');
      })
      .finally(() => {
        setLeaderboardLoading(false);
      });
  };

  useEffect(() => {
    if (!leaderboardOpen && !howToOpen) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setLeaderboardOpen(false);
        setHowToOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [leaderboardOpen, howToOpen]);

  return (
    <div className="oma-splash">
      <div className="oma-splash-card">
        <p className="oma-kicker">{meta?.dayKey ?? 'Daily'}</p>
        <h1 className="oma-splash-brand">Brasslight</h1>
        <div className="oma-splash-shot" aria-hidden="true">
          <img
            className="oma-sprite oma-sprite--dir-e oma-splash-torch"
            src={spriteSource}
            alt=""
            draggable={false}
          />
          <span className="oma-splash-laser">
            <span className="oma-splash-laser-glow" />
            <span className="oma-splash-laser-core" />
          </span>
          <span className="oma-splash-crystal">
            <img src={spriteCrystal} alt="" draggable={false} />
            <img
              className="oma-splash-crystal-lit"
              src={spriteCrystalLit}
              alt=""
              draggable={false}
            />
          </span>
        </div>
        {meta ? (
          <p className="oma-splash-machine">
            {meta.title}
            <span className="oma-par-chip"> · Par {meta.optimalMoves}</span>
          </p>
        ) : null}
        <p className="oma-splash-copy">
          {meta?.solved
            ? `Lit in ${meta.movesUsed}${
                meta.currentStreak > 0
                  ? ` · ${meta.currentStreak}-day streak`
                  : ''
              }`
            : 'Your own daily board. Turn the torch and the mirrors, open the switch, and light the crystal.'}
        </p>
        {meta && meta.currentStreak > 0 && !meta.solved ? (
          <p className="oma-splash-streak">
            {meta.currentStreak}-day streak
            {meta.longestStreak > meta.currentStreak
              ? ` · best ${meta.longestStreak}`
              : ''}
          </p>
        ) : null}
        <div className="oma-splash-actions">
          <button
            type="button"
            className="oma-btn oma-btn--primary"
            onClick={(event) => requestExpandedMode(event.nativeEvent, 'game')}
          >
            Play now
          </button>
          <button
            type="button"
            className="oma-btn oma-btn--ghost"
            onClick={() => {
              setLeaderboardOpen(false);
              setHowToOpen(true);
            }}
          >
            How to play
          </button>
          <button
            type="button"
            className="oma-btn oma-btn--ghost"
            onClick={openLeaderboard}
          >
            View leaderboard
          </button>
        </div>
      </div>
      {leaderboardOpen ? (
          <div className="oma-leaderboard-backdrop" onClick={closeLeaderboard}>
            <section
              className="oma-leaderboard"
              role="dialog"
              aria-modal="true"
              aria-label="Today's leaderboard"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="oma-leaderboard-header">
                <h2>Leaderboard</h2>
                <button
                  type="button"
                  className="oma-leaderboard-close"
                  onClick={closeLeaderboard}
                >
                  Close
                </button>
              </div>
              {leaderboard ? (
                <p className="oma-hint">{leaderboard.title}</p>
              ) : null}
              {leaderboardLoading ? <p className="oma-hint">Loading ranks…</p> : null}
              {leaderboardError ? <p className="oma-hint">{leaderboardError}</p> : null}
              {leaderboard && leaderboard.entries.length === 0 ? (
                <p className="oma-hint">No one has lit the crystal yet.</p>
              ) : null}
              {leaderboard && leaderboard.entries.length > 0 ? (
                <ol className="oma-leaderboard-list">
                  {leaderboard.entries.map((entry) => (
                    <li
                      key={`${entry.rank}-${entry.username}`}
                      className={entry.isYou ? 'is-you' : undefined}
                    >
                      <span className="oma-leaderboard-rank">{entry.rank}</span>
                      <span className="oma-leaderboard-name">{entry.username}</span>
                      <span className="oma-leaderboard-score">
                        {entry.moves} moves · {formatElapsed(entry.elapsedMs)}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : null}
            </section>
          </div>
        ) : null}
      {howToOpen ? (
        <HowToPlay
          onClose={() => setHowToOpen(false)}
          onStart={(event) => {
            setHowToOpen(false);
            requestExpandedMode(event.nativeEvent, 'game');
          }}
        />
      ) : null}
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
