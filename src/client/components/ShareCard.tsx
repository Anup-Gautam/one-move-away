import { context, showShareSheet, showToast } from '@devvit/web/client';
import { useState } from 'react';
import {
  buildShareCard,
  buildShareTitle,
} from '../../shared/shareCard';

type ShareCardProps = {
  dayKey: string;
  title: string;
  movesUsed: number;
  optimalMoves: number;
  gradeLabel: string;
  solveCount: number;
  personalBestMoves: number | null;
  totalSolves: number;
  isNewPersonalBest?: boolean | undefined;
};

export function ShareCard({
  dayKey,
  title,
  movesUsed,
  optimalMoves,
  gradeLabel,
  solveCount,
  personalBestMoves,
  totalSolves,
  isNewPersonalBest,
}: ShareCardProps) {
  const [busy, setBusy] = useState(false);

  const cardText = buildShareCard({
    dayKey,
    title,
    movesUsed,
    optimalMoves,
    solveCount,
    personalBestMoves,
    username: context.username ?? null,
  });

  const share = async () => {
    if (busy) {
      return;
    }
    setBusy(true);
    try {
      await showShareSheet({
        title: buildShareTitle(dayKey, gradeLabel),
        text: cardText,
        data: cardText.slice(0, 1024),
      });
      showToast('Share sheet opened');
    } catch (error) {
      try {
        await navigator.clipboard.writeText(cardText);
        showToast('Result copied');
      } catch {
        console.error('Share failed', error);
        showToast('Could not share result');
      }
    } finally {
      setBusy(false);
    }
  };

  const copyOnly = async () => {
    try {
      await navigator.clipboard.writeText(cardText);
      showToast('Result copied');
    } catch {
      showToast('Clipboard blocked');
    }
  };

  return (
    <section className="oma-share" aria-label="Share your result">
      <div className="oma-share-header">
        <p className="oma-kicker">{gradeLabel}</p>
        {isNewPersonalBest ? (
          <span className="oma-share-badge">Best</span>
        ) : null}
      </div>
      <p className="oma-hint">
        {totalSolves} solved
        {personalBestMoves != null ? ` · best ${personalBestMoves}` : ''}
      </p>
      <div className="oma-controls-actions">
        <button
          type="button"
          className="oma-btn oma-btn--primary"
          disabled={busy}
          onClick={() => void share()}
        >
          Share
        </button>
        <button
          type="button"
          className="oma-btn oma-btn--ghost"
          onClick={() => void copyOnly()}
        >
          Copy
        </button>
      </div>
    </section>
  );
}
