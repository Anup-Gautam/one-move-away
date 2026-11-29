import { mirrorExit } from '../../shared/beamEngine';
import type { MirrorMode, Tile } from '../../shared/types';

export type BeamRay = 'N' | 'E' | 'S' | 'W' | 'NE' | 'NW' | 'SE' | 'SW';

/** Degrees that turn the mirror diagram so its "up" matches the beam's travel. */
const AIM_DEGREES: Record<BeamRay, number> = {
  N: 0,
  NE: 45,
  E: 90,
  SE: 135,
  S: 180,
  SW: 225,
  W: 270,
  NW: 315,
};
import spriteConcave from '../assets/sprites/concave.png';
import spriteConvex from '../assets/sprites/convex.png';
import spriteCrystalLit from '../assets/sprites/crystal-lit.png';
import spriteCrystal from '../assets/sprites/crystal.png';
import spriteMirror from '../assets/sprites/mirror.png';
import spriteSource from '../assets/sprites/source.png';
import spriteSwitchOff from '../assets/sprites/switch-off.png';
import spriteSwitchOn from '../assets/sprites/switch-on.png';
import spriteWall from '../assets/sprites/wall.png';

type GameTileProps = {
  tile: Tile;
  interactive: boolean;
  disabled: boolean;
  lit?: boolean;
  powered?: boolean;
  crystalLit?: boolean;
  crystalHalf?: boolean;
  /** Direction the beam is traveling when it reaches this mirror. */
  approach?: BeamRay | null;
  onSelect: (tileId: string) => void;
};

const TILE_SPRITES = {
  source: spriteSource,
  crystal: spriteCrystal,
  crystalLit: spriteCrystalLit,
  concave: spriteConcave,
  convex: spriteConvex,
  mirror: spriteMirror,
  wall: spriteWall,
  switchOff: spriteSwitchOff,
  switchOn: spriteSwitchOn,
} as const;

export function GameTile({
  tile,
  interactive,
  disabled,
  lit = false,
  powered = false,
  crystalLit = false,
  crystalHalf = false,
  approach = null,
  onSelect,
}: GameTileProps) {
  const label = tileLabel(tile, crystalLit, crystalHalf, powered, approach);

  return (
    <button
      type="button"
      className={[
        'oma-tile',
        `oma-tile--${tile.type}`,
        tile.type === 'merger' && tile.part ? `oma-tile--merger-${tile.part}` : '',
        interactive ? 'oma-tile--interactive' : '',
        lit ? 'oma-tile--lit' : '',
        crystalLit ? 'oma-tile--crystal-lit' : '',
        crystalHalf ? 'oma-tile--crystal-half' : '',
        powered ? 'oma-tile--powered' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      aria-label={label}
      disabled={disabled || !interactive}
      onClick={() => onSelect(tile.id)}
    >
      <TileGlyph
        tile={tile}
        interactive={interactive}
        lit={lit}
        powered={powered}
        crystalLit={crystalLit}
        crystalHalf={crystalHalf}
        approach={approach}
      />
    </button>
  );
}

function tileLabel(
  tile: Tile,
  crystalLit: boolean,
  crystalHalf: boolean,
  powered: boolean,
  approach: BeamRay | null
): string {
  switch (tile.type) {
    case 'source':
      return `Laser torch facing ${tile.direction ?? '?'}. Tap to turn.`;
    case 'crystal':
      if (crystalLit) {
        return 'Crystal receiver — fully lit';
      }
      if (crystalHalf) {
        return 'Crystal receiver — one light, half lit';
      }
      return 'Crystal receiver';
    case 'mirror': {
      const mode = tile.mirror ?? 'through';
      if (!approach) {
        return `Mirror ${tile.id}, ${mirrorLabel(mode)}. Light is drawn entering from the bottom of the icon.`;
      }
      const exit = mirrorExit(mode, approach);
      return `Mirror ${tile.id}, ${mirrorLabel(mode)}. Beam arrives ${approach} and leaves ${exit}.`;
    }
    case 'merger':
      return `Merger lens ${tile.groupId ?? ''}, output ${tile.direction ?? '?'}. Two beams in, one beam out.`;
    case 'concave':
      return `Fixed concave lens, light spreads at 45° after passing, aimed ${tile.direction ?? '?'}`;
    case 'convex':
      return `Fixed convex lens, light bends inward at 45° after passing, aimed ${tile.direction ?? '?'}`;
    case 'circuit':
      return `${powered ? 'Live' : 'Dark'} circuit at ${tile.x},${tile.y}`;
    case 'emitter':
      return `${powered ? 'Firing' : 'Dormant'} relay torch facing ${tile.direction ?? '?'} at ${tile.x},${tile.y}`;
    case 'wall':
      return `Wall at ${tile.x},${tile.y}`;
    default:
      return `Empty cell at ${tile.x},${tile.y}`;
  }
}

function TileGlyph({
  tile,
  interactive,
  lit,
  powered,
  crystalLit,
  crystalHalf,
  approach,
}: {
  tile: Tile;
  interactive: boolean;
  lit: boolean;
  powered: boolean;
  crystalLit: boolean;
  crystalHalf: boolean;
  approach: BeamRay | null;
}) {
  if (tile.type === 'empty') {
    return <span className="oma-glyph oma-glyph--empty" />;
  }

  if (tile.type === 'source') {
    const dir = (tile.direction ?? 'E').toLowerCase();
    return (
      <span className={`oma-glyph oma-glyph--source oma-source--dir-${dir}`}>
        <span className="oma-torch-housing">
          <img
            className={`oma-sprite oma-sprite--dir-${dir}`}
            src={TILE_SPRITES.source}
            alt=""
            draggable={false}
          />
        </span>
        {interactive ? (
          <span className="oma-rotate-badge" aria-hidden="true">
            ↻
          </span>
        ) : null}
      </span>
    );
  }

  if (tile.type === 'mirror') {
    const mode = tile.mirror ?? 'through';
    const aim = approach ? AIM_DEGREES[approach] : 0;
    return (
      <span
        className={[
          'oma-glyph',
          'oma-glyph--mirror',
          `oma-mirror--${mode}`,
          lit ? 'is-lit' : '',
          approach ? 'is-aimed' : '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <span className="oma-mirror-aim" style={{ transform: `rotate(${aim}deg)` }}>
          <span className="oma-mirror-turret" aria-hidden="true">
            <svg className="oma-mirror-turret-svg" viewBox="0 0 64 64" fill="none">
              <circle
                cx="32"
                cy="32"
                r="25"
                stroke="rgba(196, 161, 90, 0.45)"
                strokeWidth="1.5"
                strokeDasharray="4 4"
              />
            </svg>
          </span>
          <span className={`oma-mirror-rotor is-${mode}`}>
            <img
              className="oma-sprite oma-mirror-sprite"
              src={TILE_SPRITES.mirror}
              alt=""
              draggable={false}
            />
          </span>
          <BeamCue mode={mode} />
        </span>
        {interactive ? (
          <span className="oma-rotate-badge" aria-hidden="true">
            ↻
          </span>
        ) : null}
      </span>
    );
  }

  if (tile.type === 'merger') {
    const dir = (tile.direction ?? 'E').toLowerCase();
    const vertical = dir === 'e' || dir === 'w';
    return (
      <span
        className={[
          'oma-glyph',
          'oma-glyph--merger',
          vertical ? 'oma-merger--v' : 'oma-merger--h',
          `oma-merger--${tile.part ?? 'core'}`,
          `oma-merger--out-${dir}`,
          powered ? 'is-on' : '',
        ].join(' ')}
      >
        {tile.part === 'core' ? (
          <>
            <span className="oma-merger-glass" />
            <span className="oma-merger-arrow" />
          </>
        ) : null}
      </span>
    );
  }

  if (tile.type === 'circuit' || isLegacyRelay(tile)) {
    const live = relayIsLive(tile, powered);
    return (
      <span className={`oma-glyph oma-glyph--circuit ${live ? 'is-on' : 'is-off'}`}>
        <img
          className="oma-sprite oma-switch-sprite"
          src={live ? TILE_SPRITES.switchOn : TILE_SPRITES.switchOff}
          alt=""
          draggable={false}
        />
      </span>
    );
  }

  if (tile.type === 'emitter') {
    const dir = (tile.direction ?? 'E').toLowerCase();
    return (
      <span
        className={`oma-glyph oma-glyph--emitter ${powered ? 'is-on' : 'is-off'} oma-source--dir-${dir}`}
      >
        <span className="oma-torch-housing">
          <img
            className={`oma-sprite oma-sprite--dir-${dir}`}
            src={TILE_SPRITES.source}
            alt=""
            draggable={false}
          />
        </span>
      </span>
    );
  }

  if (tile.type === 'concave' || tile.type === 'convex') {
    const dir = (tile.direction ?? 'E').toLowerCase();
    return (
      <span className={`oma-glyph oma-glyph--lens oma-lens--${tile.type} oma-lens--dir-${dir}`}>
        <img
          className="oma-sprite oma-lens-sprite"
          src={tile.type === 'convex' ? TILE_SPRITES.convex : TILE_SPRITES.concave}
          alt=""
          draggable={false}
        />
      </span>
    );
  }

  if (tile.type === 'crystal') {
    return (
      <span
        className={[
          'oma-glyph',
          'oma-glyph--crystal',
          crystalLit ? 'is-lit' : '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        {crystalLit ? (
          <span className="oma-crystal-burst" aria-hidden="true" />
        ) : null}
        <span className="oma-crystal-stack">
          <img
            className="oma-sprite oma-crystal-sprite"
            src={crystalLit ? TILE_SPRITES.crystalLit : TILE_SPRITES.crystal}
            alt=""
            draggable={false}
          />
          {crystalHalf ? (
            <img
              className="oma-sprite oma-crystal-sprite oma-crystal-half"
              src={TILE_SPRITES.crystalLit}
              alt=""
              draggable={false}
            />
          ) : null}
        </span>
      </span>
    );
  }

  if (tile.type === 'wall') {
    return (
      <span className="oma-glyph oma-glyph--wall">
        <img
          className="oma-sprite"
          src={TILE_SPRITES.wall}
          alt=""
          draggable={false}
        />
      </span>
    );
  }

  return <span className="oma-glyph oma-glyph--empty" />;
}

function BeamCue({ mode }: { mode: MirrorMode }) {
  return (
    <svg className="oma-mirror-cue" viewBox="0 0 64 64" aria-hidden="true">
      <path className="oma-cue-in" d="M32 58 V50" />
      {mode === 'left' ? (
        <polygon className="oma-cue-out" points="14,32 26,24 26,29 38,29 38,35 26,35 26,40" />
      ) : null}
      {mode === 'right' ? (
        <polygon className="oma-cue-out" points="50,32 38,24 38,29 26,29 26,35 38,35 38,40" />
      ) : null}
      {mode === 'through' ? (
        <polygon className="oma-cue-out" points="32,14 25,26 29,26 29,40 35,40 35,26 39,26" />
      ) : null}
      {mode === 'back' ? (
        <>
          <path className="oma-cue-return" d="M27 50 V36 H37 V44" />
          <polygon className="oma-cue-out" points="37,52 32,44 42,44" />
        </>
      ) : null}
    </svg>
  );
}

function mirrorLabel(mode: MirrorMode | undefined): string {
  switch (mode) {
    case 'left':
      return 'turn left';
    case 'right':
      return 'turn right';
    case 'through':
      return 'pass through';
    case 'back':
      return 'bounce back';
    default:
      return 'unset';
  }
}

function isLegacyRelay(tile: Tile): boolean {
  const kind = tile.type as string;
  return kind === 'switch' || kind === 'gate';
}

function relayIsLive(tile: Tile, powered: boolean): boolean {
  const kind = tile.type as string;
  if (kind === 'gate') {
    return Boolean((tile as Tile & { open?: boolean }).open);
  }
  if (kind === 'switch') {
    return false;
  }
  return powered;
}
