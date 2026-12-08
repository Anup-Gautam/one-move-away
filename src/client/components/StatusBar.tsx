type StatusBarProps = {
  title: string;
  dayKey: string;
  optimalMoves: number;
  movesUsed: number;
  currentStreak: number;
};

export function StatusBar({
  title,
  dayKey,
  optimalMoves,
  movesUsed,
  currentStreak,
}: StatusBarProps) {
  return (
    <header className="oma-status">
      <div>
        <p className="oma-kicker">{dayKey || 'Today'}</p>
        <h1 className="oma-title">{title}</h1>
        <p className="oma-subtitle">
          Par {optimalMoves}
          {currentStreak > 0 ? ` · ${currentStreak}-day streak` : ''}
        </p>
      </div>
      <div className="oma-energy" aria-live="polite">
        <span className="oma-energy-label">Moves</span>
        <strong className="oma-energy-value">{movesUsed}</strong>
      </div>
    </header>
  );
}
