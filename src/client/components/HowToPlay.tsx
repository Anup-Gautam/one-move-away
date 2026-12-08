import { useEffect, useState, type MouseEvent } from 'react';
import spriteCrystalLit from '../assets/sprites/crystal-lit.png';
import spriteCrystal from '../assets/sprites/crystal.png';
import spriteMirror from '../assets/sprites/mirror.png';
import spriteSource from '../assets/sprites/source.png';
import spriteSwitchOff from '../assets/sprites/switch-off.png';
import spriteSwitchOn from '../assets/sprites/switch-on.png';
import type { MirrorMode } from '../../shared/types';

const TORCH_DIRS = ['n', 'e', 's', 'w'] as const;
const MIRROR_MODES = ['left', 'right', 'through', 'back'] as const;

const TORCH_NAMES: Record<(typeof TORCH_DIRS)[number], string> = {
  n: 'north',
  e: 'east',
  s: 'south',
  w: 'west',
};

const MIRROR_NAMES: Record<MirrorMode, string> = {
  left: 'turns the beam left',
  right: 'turns the beam right',
  through: 'lets the beam pass',
  back: 'bounces the beam back',
};

type HowToPlayProps = {
  onClose: () => void;
  onStart: (event: MouseEvent<HTMLButtonElement>) => void;
};

export function HowToPlay({ onClose, onStart }: HowToPlayProps) {
  const [tick, setTick] = useState(0);
  const [animated, setAnimated] = useState(true);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => setAnimated(!media.matches);
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, []);

  useEffect(() => {
    if (!animated) {
      return;
    }
    const id = window.setInterval(() => {
      setTick((value) => value + 1);
    }, 1100);
    return () => window.clearInterval(id);
  }, [animated]);

  const torch = TORCH_DIRS[(tick + 1) % TORCH_DIRS.length] ?? 'e';
  const mirror = MIRROR_MODES[tick % MIRROR_MODES.length] ?? 'left';
  const torchAimed = torch === 'e';
  const switchOn = tick % 2 === 1;

  return (
    <div className="oma-leaderboard-backdrop" onClick={onClose}>
      <section
        className="oma-howto"
        role="dialog"
        aria-modal="true"
        aria-labelledby="oma-howto-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="oma-leaderboard-header">
          <h2 id="oma-howto-title">How to play</h2>
          <button type="button" className="oma-leaderboard-close" onClick={onClose}>
            Close
          </button>
        </div>

        <article className="oma-howto-step">
          <h3>1. Turn the torch</h3>
          <div className="oma-splash-shot oma-howto-shot" aria-hidden="true">
            <span className="oma-howto-piece">
              <img
                className={`oma-sprite oma-sprite--dir-${torch} oma-splash-torch`}
                src={spriteSource}
                alt=""
                draggable={false}
              />
              <span className="oma-rotate-badge">↻</span>
            </span>
            <span className={`oma-splash-laser${torchAimed ? '' : ' is-held'}`}>
              <span className="oma-splash-laser-glow" />
              <span className="oma-splash-laser-core" />
            </span>
            <span className="oma-splash-crystal">
              <img src={spriteCrystal} alt="" draggable={false} />
              <img
                className={`oma-splash-crystal-lit${torchAimed ? '' : ' is-held'}`}
                src={spriteCrystalLit}
                alt=""
                draggable={false}
              />
            </span>
          </div>
          <p>Tap the torch. It turns {TORCH_NAMES[torch]}. The beam only leaves in the direction it faces.</p>
        </article>

        <article className="oma-howto-step">
          <h3>2. Set the mirrors</h3>
          <div className="oma-howto-rig" aria-hidden="true">
            <span className="oma-howto-laser">
              <span className="oma-splash-laser-glow" />
              <span className="oma-splash-laser-core" />
            </span>
            <span className="oma-howto-piece">
              <span className={`oma-glyph oma-glyph--mirror is-lit oma-mirror--${mirror}`}>
                <span className="oma-mirror-aim">
                  <span className={`oma-mirror-rotor is-${mirror}`}>
                    <img
                      className="oma-sprite oma-mirror-sprite"
                      src={spriteMirror}
                      alt=""
                      draggable={false}
                    />
                  </span>
                </span>
                <span className="oma-rotate-badge">↻</span>
              </span>
            </span>
            <span className={`oma-howto-laser oma-howto-laser--out is-${mirror}`}>
              <span className="oma-splash-laser-glow" />
              <span className="oma-splash-laser-core" />
            </span>
          </div>
          <p>Tap a mirror. This one {MIRROR_NAMES[mirror]}.</p>
        </article>

        <article className="oma-howto-step">
          <h3>3. Light the crystal</h3>
          <div className="oma-howto-switch" aria-hidden="true">
            <img
              className="oma-sprite oma-switch-sprite"
              src={switchOn ? spriteSwitchOn : spriteSwitchOff}
              alt=""
              draggable={false}
            />
            <span className={`oma-howto-laser oma-howto-laser--short${switchOn ? '' : ' is-held'}`}>
              <span className="oma-splash-laser-glow" />
              <span className="oma-splash-laser-core" />
            </span>
            <img
              className={`oma-sprite oma-sprite--dir-e oma-howto-relay${switchOn ? '' : ' is-off'}`}
              src={spriteSource}
              alt=""
              draggable={false}
            />
          </div>
          <p>
            Send the beam into the crystal. A switch along the way turns on a second torch. Any path that lights the crystal wins. Fewer moves, then less time, ranks higher.
          </p>
        </article>

        <button type="button" className="oma-btn oma-btn--primary oma-howto-start" onClick={onStart}>
          Start Playing
        </button>
      </section>
    </div>
  );
}
