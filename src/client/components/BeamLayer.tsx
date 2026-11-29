import { useState, type CSSProperties } from 'react';
import type { BeamPath, BeamResult } from '../../shared/types';

type BeamLayerProps = {
  beam: BeamResult;
  width: number;
  height: number;
};

type Point = { x: number; y: number };

const FACE_STOPS = new Set(['wall', 'emitter', 'convex', 'concave']);

/** Pull the last point back so the beam stops on a blocking tile's near face. */
function stopOnFace(ends: Point[], path: BeamPath): void {
  const lastSegment = path.segments.at(-1);
  if (!lastSegment || !FACE_STOPS.has(path.terminatedBy)) {
    return;
  }
  const endDx = Math.sign(lastSegment.to.x - lastSegment.from.x);
  const endDy = Math.sign(lastSegment.to.y - lastSegment.from.y);
  const last = ends.at(-1);
  if (!last) {
    return;
  }
  last.x = lastSegment.to.x + 0.5 - endDx * 0.28;
  last.y = lastSegment.to.y + 0.5 - endDy * 0.28;
}

function samePoint(a: Point, b: Point): boolean {
  return Math.abs(a.x - b.x) < 0.02 && Math.abs(a.y - b.y) < 0.02;
}

/** Length of the shared start. A new path grows from its first point. */
function sharedPrefixLength(current: Point[], previous: Point[] | undefined): number {
  const start = current[0];
  const previousStart = previous?.[0];
  if (!previous || !start || !previousStart || !samePoint(start, previousStart)) {
    return 0;
  }

  let length = 0;
  const count = Math.min(current.length, previous.length);
  for (let index = 1; index < count; index += 1) {
    const point = current[index];
    const prior = previous[index];
    const before = current[index - 1];
    if (!point || !prior || !before || !samePoint(point, prior)) {
      break;
    }
    length += Math.hypot(point.x - before.x, point.y - before.y);
  }
  return length;
}

function pathLength(points: Point[]): number {
  let length = 0;
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const point = points[index];
    if (!previous || !point) {
      continue;
    }
    length += Math.hypot(point.x - previous.x, point.y - previous.y);
  }
  return length;
}

function pathPoints(path: BeamPath): Point[] | null {
  const first = path.segments[0];
  if (!first) {
    return null;
  }
  const dx = Math.sign(first.to.x - first.from.x);
  const dy = Math.sign(first.to.y - first.from.y);
  const ends = path.segments.map((segment) => ({
    x: segment.to.x + 0.5,
    y: segment.to.y + 0.5,
  }));
  stopOnFace(ends, path);
  return [
    {
      x: first.from.x + 0.5 + dx * 0.25,
      y: first.from.y + 0.5 + dy * 0.25,
    },
    ...ends,
  ];
}

function pathSignature(points: Point[]): string {
  return points.map((point) => `${point.x},${point.y}`).join(' ');
}

type BeamMemory = {
  previous: Map<string, Point[]>;
  /** How much of each exact path should still draw in. Kept so later renders do not restart it. */
  grows: Map<string, number>;
};

export function BeamLayer({ beam, width, height }: BeamLayerProps) {
  const paths = beam.paths
    .map((path) => ({ path, points: pathPoints(path) }))
    .filter((entry): entry is { path: BeamPath; points: Point[] } => entry.points !== null);
  const [memory, setMemory] = useState<BeamMemory>(() => ({
    previous: new Map(),
    grows: new Map(),
  }));
  const signature = paths
    .map((entry) => `${entry.path.originId}:${pathSignature(entry.points)}`)
    .join('|');
  const [seen, setSeen] = useState<string | null>(null);

  if (seen !== signature) {
    setSeen(signature);
    setMemory((current) => {
      const grows = new Map(current.grows);
      const live = new Set<string>();
      for (const entry of paths) {
        const key = `${entry.path.originId}:${pathSignature(entry.points)}`;
        live.add(key);
        if (grows.has(key)) {
          continue;
        }
        const length = Math.max(pathLength(entry.points), 0.01);
        const kept = sharedPrefixLength(entry.points, current.previous.get(entry.path.originId));
        grows.set(key, Math.max(length - kept, 0));
      }
      for (const key of grows.keys()) {
        if (!live.has(key)) {
          grows.delete(key);
        }
      }
      return {
        previous: new Map(paths.map((entry) => [entry.path.originId, entry.points])),
        grows,
      };
    });
  }

  if (paths.length === 0) {
    return null;
  }

  const glow = beam.hitCrystal ? '#ffd859' : '#3ce8ff';
  const core = beam.hitCrystal ? '#fff099' : '#8ef4ff';

  return (
    <svg
      className={`oma-beam oma-beam--live${beam.hitCrystal ? ' oma-beam--solved' : ''}`}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="oma-impact-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
          <stop offset="45%" stopColor={beam.hitCrystal ? '#ffe268' : '#53e0ff'} stopOpacity="0.9" />
          <stop offset="100%" stopColor={beam.hitCrystal ? '#ffae00' : '#53e0ff'} stopOpacity="0" />
        </radialGradient>
      </defs>

      {paths.map(({ path, points }) => {
        const rendered = points.map((point) => `${point.x},${point.y}`).join(' ');
        const length = Math.max(pathLength(points), 0.01);
        const pathKey = `${path.originId}:${rendered}`;
        const remembered = memory.grows.get(pathKey);
        const kept =
          remembered === undefined
            ? sharedPrefixLength(points, memory.previous.get(path.originId))
            : length - remembered;
        const grow = remembered ?? Math.max(length - kept, 0);
        const duration = grow < 0.05 ? 0 : Math.min(0.7, 0.16 + grow * 0.07);
        const shotClass = duration > 0 ? 'oma-beam-shot' : undefined;
        const draw: CSSProperties = {
          strokeDasharray: length,
          strokeDashoffset: duration === 0 ? 0 : grow,
          animationDuration: `${duration}s`,
        };
        const end = points.at(-1);
        return (
          <g key={pathKey} style={{ ['--beam-draw' as string]: `${duration}s` }}>
            <polyline
              className={shotClass}
              points={rendered}
              fill="none"
              stroke={glow}
              strokeWidth="0.14"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.38"
              style={draw}
            />
            <polyline
              className={shotClass}
              points={rendered}
              fill="none"
              stroke={core}
              strokeWidth="0.075"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.92"
              style={draw}
            />
            <polyline
              className={shotClass}
              points={rendered}
              fill="none"
              stroke="#ffffff"
              strokeWidth="0.025"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.95"
              style={draw}
            />
            {end && path.hitCrystal ? (
              <g className="oma-beam-goal-hit">
                <circle cx={end.x} cy={end.y} r="0.44" fill="url(#oma-impact-glow)" />
                <circle
                  cx={end.x}
                  cy={end.y}
                  r="0.32"
                  fill="none"
                  stroke="#ffe680"
                  strokeWidth="0.03"
                  strokeDasharray="0.09 0.07"
                  className="oma-beam-goal-ring"
                />
              </g>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}
