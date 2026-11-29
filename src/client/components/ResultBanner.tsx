type ResultBannerProps = {
  kind: 'win' | 'out' | 'expired';
  movesUsed: number;
  optimalMoves: number;
  resultLabel: string;
  onRefresh: () => void;
};

export function ResultBanner({
  kind,
  movesUsed,
  optimalMoves,
  resultLabel,
  onRefresh,
}: ResultBannerProps) {
  const heading =
    kind === 'win' ? resultLabel : kind === 'expired' ? 'Archived' : 'No moves';
  const action = kind === 'expired' ? 'Load today' : 'Refresh';

  return (
    <section
      className={`oma-banner ${kind === 'win' ? 'oma-banner--win' : 'oma-banner--neutral'}`}
      aria-live="polite"
    >
      <h2>{heading}</h2>
      <p>
        {movesUsed}
        <span className="oma-hint"> / Par {optimalMoves}</span>
      </p>
      <div className="oma-controls-actions">
        <button type="button" className="oma-btn oma-btn--primary" onClick={onRefresh}>
          {action}
        </button>
      </div>
    </section>
  );
}
