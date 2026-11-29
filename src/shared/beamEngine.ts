import { createTileMap, findTilesByType, isInBounds } from './board.ts';
import type {
  BeamPath,
  BeamResult,
  BeamTermination,
  Board,
  Direction,
  MirrorMode,
  Tile,
} from './types.ts';

const OPPOSITE: Record<Direction, Direction> = {
  N: 'S',
  S: 'N',
  E: 'W',
  W: 'E',
};

type RayDir = Direction | 'NE' | 'NW' | 'SE' | 'SW';

const RAY_STEP: Record<RayDir, readonly [number, number]> = {
  N: [0, -1],
  E: [1, 0],
  S: [0, 1],
  W: [-1, 0],
  NE: [1, -1],
  NW: [-1, -1],
  SE: [1, 1],
  SW: [-1, 1],
};

function isCardinal(direction: RayDir): direction is Direction {
  return (
    direction === 'N' ||
    direction === 'E' ||
    direction === 'S' ||
    direction === 'W'
  );
}

/** Two 45° rays leaving a lens in the direction the beam is traveling. */
function divergingRays(travel: Direction): [RayDir, RayDir] {
  switch (travel) {
    case 'E':
      return ['NE', 'SE'];
    case 'W':
      return ['NW', 'SW'];
    case 'N':
      return ['NE', 'NW'];
    case 'S':
      return ['SE', 'SW'];
  }
}

/**
 * Cardinal beams turn 90°. A diagonal lens beam turns 45° onto a cardinal.
 * `through` keeps the heading. `back` reverses it.
 */
const TURN_LEFT: Record<RayDir, RayDir> = {
  N: 'W',
  E: 'N',
  S: 'E',
  W: 'S',
  NE: 'N',
  SE: 'E',
  SW: 'S',
  NW: 'W',
};

const TURN_RIGHT: Record<RayDir, RayDir> = {
  N: 'E',
  E: 'S',
  S: 'W',
  W: 'N',
  NE: 'E',
  SE: 'S',
  SW: 'W',
  NW: 'N',
};

const TURN_BACK: Record<RayDir, RayDir> = {
  N: 'S',
  S: 'N',
  E: 'W',
  W: 'E',
  NE: 'SW',
  SW: 'NE',
  SE: 'NW',
  NW: 'SE',
};

function asMirrorMode(mirror: string | undefined): MirrorMode {
  if (
    mirror === 'left' ||
    mirror === 'right' ||
    mirror === 'through' ||
    mirror === 'back'
  ) {
    return mirror;
  }
  if (mirror === '/') {
    return 'left';
  }
  if (mirror === '\\') {
    return 'right';
  }
  return 'through';
}

export function mirrorExit(mode: MirrorMode, incoming: RayDir): RayDir {
  if (mode === 'through') {
    return incoming;
  }
  if (mode === 'back') {
    return TURN_BACK[incoming];
  }
  if (mode === 'left') {
    return TURN_LEFT[incoming];
  }
  return TURN_RIGHT[incoming];
}

type RayJob = {
  originId: string;
  x: number;
  y: number;
  direction: RayDir;
  /** Facings to apply after each step. Used by a convex lens to bend inward. */
  turns?: RayDir[];
  /** Stop after this many steps. The matching convex ray ends on the focal cell. */
  stopAfter?: number;
};

function inwardRay(outward: RayDir, pair: RayDir[]): RayDir {
  return pair.find((ray) => ray !== outward) ?? outward;
}

function convexExit(
  axis: Direction,
  outward: RayDir,
  pair: RayDir[],
  index: number
): Pick<RayJob, 'turns' | 'stopAfter'> {
  const inward = inwardRay(outward, pair);
  if (index === 0) {
    return { turns: [inward, axis] };
  }
  return { turns: [inward], stopAfter: 2 };
}

type TraceStop = {
  segments: BeamPath['segments'];
  terminatedBy: BeamTermination;
  hitCrystal: boolean;
  /** Set when this laser lands on a circuit and is absorbed by it. */
  circuitId?: string;
  /** Set when a lens lets this laser pass through and leave at 45°. */
  splitDirections?: RayDir[];
  /** Convex rays bend back together. Concave rays keep spreading. */
  converge?: boolean;
  axis?: Direction;
  /** Set when this laser is absorbed by one cell of a merger lens. */
  mergerGroupId?: string;
  mergerCellId?: string;
};

/**
 * Trace one laser from (startX, startY) facing `direction`.
 * Circuits power a second torch. Lenses let the beam pass through at 45°.
 */
function traceOne(
  board: Board,
  cells: Map<string, Tile>,
  startX: number,
  startY: number,
  direction: RayDir,
  options?: { turns?: RayDir[]; stopAfter?: number }
): TraceStop {
  let x = startX;
  let y = startY;
  let facing = direction;
  const turns = options?.turns ? [...options.turns] : [];
  const stopAfter = options?.stopAfter;
  const segments: TraceStop['segments'] = [];
  const visited = new Set<string>();
  let steps = 0;

  while (true) {
    const visitKey = `${x},${y},${facing}`;
    if (visited.has(visitKey)) {
      return { segments, terminatedBy: 'loop', hitCrystal: false };
    }
    visited.add(visitKey);

    const step = RAY_STEP[facing];
    const nx = x + step[0];
    const ny = y + step[1];

    if (!isInBounds(board, nx, ny)) {
      return { segments, terminatedBy: 'boundary', hitCrystal: false };
    }

    segments.push({ from: { x, y }, to: { x: nx, y: ny } });
    steps += 1;

    const tile = cells.get(`${nx},${ny}`);

    if (tile?.type === 'wall') {
      return { segments, terminatedBy: 'wall', hitCrystal: false };
    }

    if (tile?.type === 'emitter') {
      return { segments, terminatedBy: 'emitter', hitCrystal: false };
    }

    if (tile?.type === 'circuit') {
      return {
        segments,
        terminatedBy: 'circuit',
        hitCrystal: false,
        circuitId: tile.id,
      };
    }

    if (tile?.type === 'merger') {
      return {
        segments,
        terminatedBy: 'merger',
        hitCrystal: false,
        ...(tile.groupId ? { mergerGroupId: tile.groupId } : {}),
        mergerCellId: tile.id,
      };
    }

    if (tile?.type === 'crystal') {
      return { segments, terminatedBy: 'crystal', hitCrystal: true };
    }

    if (tile?.type === 'concave' || tile?.type === 'convex') {
      if (!tile.direction) {
        throw new Error(`Lens "${tile.id}" is missing a direction`);
      }
      const travel = facing;
      const aligned =
        isCardinal(travel) &&
        (travel === tile.direction || travel === OPPOSITE[tile.direction]);
      if (!aligned) {
        return { segments, terminatedBy: tile.type, hitCrystal: false };
      }
      return {
        segments,
        terminatedBy: 'split',
        hitCrystal: false,
        splitDirections: divergingRays(travel),
        converge: tile.type === 'convex',
        axis: travel,
      };
    }

    if (tile?.type === 'mirror') {
      facing = mirrorExit(asMirrorMode(tile.mirror), facing);
    }

    if (stopAfter !== undefined && steps >= stopAfter) {
      return { segments, terminatedBy: 'boundary', hitCrystal: false };
    }

    const nextFacing = turns.shift();
    if (nextFacing) {
      facing = nextFacing;
    }

    x = nx;
    y = ny;
  }
}

/**
 * Deterministic ray tracer.
 * The torch always fires. A circuit powers a linked emitter.
 * A concave lens spreads the beam into two 45° rays.
 * A convex lens bends those rays back together.
 */
export function traceBeam(board: Board): BeamResult {
  const sources = findTilesByType(board, 'source');
  const source = sources[0];

  if (!source || sources.length !== 1 || !source.direction) {
    throw new Error('Board must contain exactly one directed source');
  }

  const cells = createTileMap(board);
  const tilesById = new Map(board.tiles.map((tile) => [tile.id, tile]));
  const paths: BeamPath[] = [];
  const poweredCircuitIds: string[] = [];
  const poweredEmitterIds: string[] = [];
  const poweredMergerIds: string[] = [];
  const firedEmitters = new Set<string>();
  const firedMergers = new Set<string>();
  const mergerHits = new Map<string, Set<string>>();
  const seenDepartures = new Set<string>();
  const mergerGroups = new Map<string, Tile[]>();
  for (const tile of board.tiles) {
    if (tile.type === 'merger' && tile.groupId) {
      const group = mergerGroups.get(tile.groupId) ?? [];
      group.push(tile);
      mergerGroups.set(tile.groupId, group);
    }
  }

  const queue: RayJob[] = [
    {
      originId: source.id,
      x: source.x,
      y: source.y,
      direction: source.direction,
    },
  ];
  seenDepartures.add(`${source.x},${source.y},${source.direction}`);

  while (queue.length > 0 && paths.length < 16) {
    const job = queue.shift();
    if (!job) {
      break;
    }

    const traced = traceOne(board, cells, job.x, job.y, job.direction, {
      ...(job.turns ? { turns: job.turns } : {}),
      ...(job.stopAfter !== undefined ? { stopAfter: job.stopAfter } : {}),
    });
    paths.push({
      originId: job.originId,
      segments: traced.segments,
      terminatedBy: traced.terminatedBy,
      hitCrystal: traced.hitCrystal,
    });

    const landed = traced.segments.at(-1)?.to;
    if (landed && traced.splitDirections && traced.axis) {
      const rays = traced.splitDirections;
      const axis = traced.axis;
      rays.forEach((direction, index) => {
        const departKey = `${landed.x},${landed.y},${direction}`;
        if (seenDepartures.has(departKey)) {
          return;
        }
        seenDepartures.add(departKey);
        queue.push({
          originId: `lens-${landed.x}-${landed.y}-${direction}`,
          x: landed.x,
          y: landed.y,
          direction,
          ...(traced.converge ? convexExit(axis, direction, rays, index) : {}),
        });
      });
    }

    if (traced.mergerGroupId && traced.mergerCellId) {
      const hits = mergerHits.get(traced.mergerGroupId) ?? new Set<string>();
      hits.add(traced.mergerCellId);
      mergerHits.set(traced.mergerGroupId, hits);
      const group = mergerGroups.get(traced.mergerGroupId) ?? [];
      const wings = group.filter((tile) => tile.part === 'a' || tile.part === 'b');
      const core = group.find((tile) => tile.part === 'core');
      const bothWings =
        wings.length === 2 && wings.every((wing) => hits.has(wing.id));
      if (
        bothWings &&
        core?.direction &&
        !firedMergers.has(traced.mergerGroupId)
      ) {
        firedMergers.add(traced.mergerGroupId);
        poweredMergerIds.push(traced.mergerGroupId);
        const departKey = `${core.x},${core.y},${core.direction}`;
        if (!seenDepartures.has(departKey)) {
          seenDepartures.add(departKey);
          queue.push({
            originId: `merger-${traced.mergerGroupId}`,
            x: core.x,
            y: core.y,
            direction: core.direction,
          });
        }
      }
    }

    if (!traced.circuitId || poweredCircuitIds.includes(traced.circuitId)) {
      continue;
    }

    poweredCircuitIds.push(traced.circuitId);
    const circuit = tilesById.get(traced.circuitId);
    const emitter = circuit?.targetId
      ? tilesById.get(circuit.targetId)
      : undefined;

    if (
      emitter?.type !== 'emitter' ||
      !emitter.direction ||
      firedEmitters.has(emitter.id)
    ) {
      continue;
    }

    firedEmitters.add(emitter.id);
    poweredEmitterIds.push(emitter.id);
    const departKey = `${emitter.x},${emitter.y},${emitter.direction}`;
    if (!seenDepartures.has(departKey)) {
      seenDepartures.add(departKey);
      queue.push({
        originId: emitter.id,
        x: emitter.x,
        y: emitter.y,
        direction: emitter.direction,
      });
    }
  }

  const crystal = findTilesByType(board, 'crystal')[0];
  const crystalRequired = Math.max(1, crystal?.requiredHits ?? 1);
  const crystalHits = paths.filter((path) => path.hitCrystal).length;
  const solved = crystalHits >= crystalRequired;

  return {
    paths,
    segments: paths.flatMap((path) => path.segments),
    hitCrystal: solved,
    terminatedBy: solved
      ? 'crystal'
      : (paths[0]?.terminatedBy ?? 'boundary'),
    poweredCircuitIds,
    poweredEmitterIds,
    poweredMergerIds,
    crystalHits,
    crystalRequired,
  };
}
