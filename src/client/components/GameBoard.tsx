import { createTileMap } from '../../shared/board';
import type { BeamResult, Board, Position } from '../../shared/types';
import { BeamLayer } from './BeamLayer';
import { GameTile, type BeamRay } from './GameTile';

const RAY_BY_STEP: Record<string, BeamRay> = {
  '0,-1': 'N',
  '1,-1': 'NE',
  '1,0': 'E',
  '1,1': 'SE',
  '0,1': 'S',
  '-1,1': 'SW',
  '-1,0': 'W',
  '-1,-1': 'NW',
};

function rayBetween(from: Position, to: Position): BeamRay | null {
  const dx = Math.sign(to.x - from.x);
  const dy = Math.sign(to.y - from.y);
  return RAY_BY_STEP[`${dx},${dy}`] ?? null;
}

type GameBoardProps = {
  board: Board;
  beam: BeamResult;
  interactive: boolean;
  onActivateTile: (tileId: string) => void;
};

export function GameBoard({
  board,
  beam,
  interactive,
  onActivateTile,
}: GameBoardProps) {
  const tilesByCoord = createTileMap(board);
  const beamLitCoords = new Set<string>();
  for (const segment of beam.segments) {
    beamLitCoords.add(`${segment.to.x},${segment.to.y}`);
  }
  const poweredCircuits = new Set(beam.poweredCircuitIds);
  const poweredEmitters = new Set(beam.poweredEmitterIds);
  const poweredMergers = new Set(beam.poweredMergerIds);
  const approachByCoord = new Map<string, BeamRay>();
  for (const segment of beam.segments) {
    const key = `${segment.to.x},${segment.to.y}`;
    if (approachByCoord.has(key)) {
      continue;
    }
    const ray = rayBetween(segment.from, segment.to);
    if (ray) {
      approachByCoord.set(key, ray);
    }
  }

  const cells = [];

  for (let y = 0; y < board.height; y += 1) {
    for (let x = 0; x < board.width; x += 1) {
      const tile = tilesByCoord.get(`${x},${y}`);
      if (!tile) {
        continue;
      }
      const canInteract =
        interactive && (tile.type === 'mirror' || tile.type === 'source');
      const isMergerPowered =
        tile.type === 'merger' &&
        tile.groupId !== undefined &&
        poweredMergers.has(tile.groupId);
      const isPowered =
        (tile.type === 'circuit' && poweredCircuits.has(tile.id)) ||
        (tile.type === 'emitter' && poweredEmitters.has(tile.id)) ||
        isMergerPowered;
      const isLit = beamLitCoords.has(`${x},${y}`) || isPowered;
      const isCrystalLit = tile.type === 'crystal' && beam.hitCrystal;
      const isCrystalHalf =
        tile.type === 'crystal' && !beam.hitCrystal && beam.crystalHits > 0;
      cells.push(
        <GameTile
          key={tile.id}
          tile={tile}
          interactive={canInteract}
          disabled={!interactive}
          lit={isLit}
          powered={isPowered}
          crystalLit={isCrystalLit}
          crystalHalf={isCrystalHalf}
          approach={
            tile.type === 'mirror'
              ? (approachByCoord.get(`${x},${y}`) ?? null)
              : null
          }
          onSelect={onActivateTile}
        />
      );
    }
  }

  return (
    <div className="oma-board-shell">
      <div
        className="oma-board"
        style={{
          gridTemplateColumns: `repeat(${board.width}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${board.height}, minmax(0, 1fr))`,
        }}
      >
        {cells}
        <div className="oma-board-overlay">
          <BeamLayer beam={beam} width={board.width} height={board.height} />
        </div>
      </div>
    </div>
  );
}
