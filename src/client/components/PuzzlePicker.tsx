import type { PuzzleCatalogItem } from '../../shared/gameApi';

type PuzzlePickerProps = {
  puzzles: PuzzleCatalogItem[];
  currentDefinitionId: string | null;
  busy: boolean;
  onSelect: (definitionId: string) => void;
};

export function PuzzlePicker({
  puzzles,
  currentDefinitionId,
  busy,
  onSelect,
}: PuzzlePickerProps) {
  const current = puzzles.find((puzzle) => puzzle.id === currentDefinitionId);

  return (
    <section className="oma-picker" aria-label="Levels">
      <div className="oma-level-row">
        {puzzles.map((puzzle) => {
          const active = puzzle.id === currentDefinitionId;
          const number = puzzle.id.replace('puzzle-', '');
          return (
            <button
              key={puzzle.id}
              type="button"
              className={`oma-level-chip${active ? ' is-active' : ''}`}
              disabled={busy || active}
              aria-label={puzzle.title}
              aria-pressed={active}
              onClick={() => onSelect(puzzle.id)}
            >
              {number}
            </button>
          );
        })}
      </div>
      {current ? <p className="oma-level-name">{current.title}</p> : null}
    </section>
  );
}
