import type { ActivityItem } from '../../shared/events';

type ActivityFeedProps = {
  items: ActivityItem[];
  connected: boolean;
  solveCount: number;
};

export function ActivityFeed({
  items,
  connected,
  solveCount,
}: ActivityFeedProps) {
  if (items.length === 0 && solveCount === 0) {
    return null;
  }

  return (
    <section className="oma-feed" aria-label="Recent moves">
      <div className="oma-feed-header">
        <h2 className="oma-feed-title">Moves</h2>
        <span className={`oma-live-dot ${connected ? 'is-on' : 'is-off'}`}>
          {connected ? solveCount : '—'}
        </span>
      </div>
      {items.length > 0 ? (
        <ol className="oma-feed-list">
          {items.map((item) => (
            <li key={`${item.moveId}-${item.version}`}>
              <span>{item.tileId}</span>
              <span className="oma-feed-meta">{item.version - 1}</span>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}
