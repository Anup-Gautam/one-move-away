/**
 * Tiny Web Audio SFX for Brasslight. No asset files — short synth blips
 * that unlock on the first tap (browser autoplay rules).
 */

type ToneOpts = {
  type?: OscillatorType;
  frequency: number;
  endFrequency?: number;
  duration: number;
  gain?: number;
  delay?: number;
  attack?: number;
};

let sharedContext: AudioContext | null = null;
let unlocked = false;
let globalUiInstalled = false;

function context(): AudioContext | null {
  if (typeof window === 'undefined') {
    return null;
  }
  if (!sharedContext) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctor) {
      return null;
    }
    sharedContext = new Ctor();
  }
  return sharedContext;
}

/** Call from a user gesture so later SFX can play. */
export async function unlockSfx(): Promise<void> {
  const ctx = context();
  if (!ctx) {
    return;
  }
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      return;
    }
  }
  unlocked = ctx.state === 'running';
}

function runSfx(play: (ctx: AudioContext) => void): void {
  const ctx = context();
  if (!ctx) {
    return;
  }
  const go = () => {
    unlocked = true;
    play(ctx);
  };
  if (ctx.state === 'suspended') {
    void ctx.resume().then(go).catch(() => undefined);
    return;
  }
  go();
}

function canPlay(): AudioContext | null {
  const ctx = context();
  if (!ctx || !unlocked || ctx.state !== 'running') {
    return null;
  }
  return ctx;
}

function tone(ctx: AudioContext, opts: ToneOpts): void {
  const now = ctx.currentTime + (opts.delay ?? 0);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const peak = opts.gain ?? 0.08;
  const attack = opts.attack ?? 0.008;

  osc.type = opts.type ?? 'sine';
  osc.frequency.setValueAtTime(opts.frequency, now);
  if (opts.endFrequency != null) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(opts.endFrequency, 1),
      now + opts.duration
    );
  }

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peak, now + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + opts.duration + 0.02);
}

function noiseBurst(
  ctx: AudioContext,
  opts: {
    duration: number;
    gain?: number;
    delay?: number;
    frequency: number;
    q?: number;
  }
): void {
  const now = ctx.currentTime + (opts.delay ?? 0);
  const length = Math.max(1, Math.floor(ctx.sampleRate * opts.duration));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / length);
  }

  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = opts.frequency;
  filter.Q.value = opts.q ?? 4;
  const gain = ctx.createGain();
  const peak = opts.gain ?? 0.06;
  gain.gain.setValueAtTime(peak, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

  source.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  source.start(now);
  source.stop(now + opts.duration + 0.02);
}

/** Soft UI tick for buttons, closes, and menus. */
export function playUiTap(): void {
  runSfx((ctx) => {
    tone(ctx, {
      type: 'triangle',
      frequency: 740,
      endFrequency: 420,
      duration: 0.06,
      gain: 0.04,
      attack: 0.003,
    });
  });
}

/** Slightly brighter tick for primary CTAs. */
export function playUiConfirm(): void {
  runSfx((ctx) => {
    tone(ctx, {
      type: 'sine',
      frequency: 660,
      endFrequency: 990,
      duration: 0.08,
      gain: 0.05,
      attack: 0.004,
    });
    tone(ctx, {
      type: 'triangle',
      frequency: 990,
      endFrequency: 1320,
      duration: 0.1,
      gain: 0.028,
      delay: 0.02,
      attack: 0.004,
    });
  });
}

/** Soft whoosh when a mirror (or torch) turns. */
export function playMirrorSwoop(): void {
  runSfx((ctx) => {
    tone(ctx, {
      type: 'triangle',
      frequency: 520,
      endFrequency: 220,
      duration: 0.12,
      gain: 0.045,
    });
    noiseBurst(ctx, {
      duration: 0.1,
      frequency: 900,
      q: 2.2,
      gain: 0.028,
    });
  });
}

/** Laser travel — quick rising zoop. */
export function playLaserZoop(pathCount = 1): void {
  const ctx = canPlay();
  if (!ctx) {
    return;
  }
  const voices = Math.min(Math.max(pathCount, 1), 3);
  for (let i = 0; i < voices; i += 1) {
    tone(ctx, {
      type: 'sawtooth',
      frequency: 280 + i * 40,
      endFrequency: 980 + i * 120,
      duration: 0.11 + i * 0.02,
      gain: 0.035 / voices,
      delay: i * 0.018,
      attack: 0.004,
    });
  }
}

/** Beam kissed a brick. */
export function playBrickClank(delay = 0): void {
  const ctx = canPlay();
  if (!ctx) {
    return;
  }
  tone(ctx, {
    type: 'square',
    frequency: 140,
    endFrequency: 70,
    duration: 0.09,
    gain: 0.05,
    delay,
    attack: 0.002,
  });
  noiseBurst(ctx, {
    duration: 0.07,
    frequency: 380,
    q: 1.4,
    gain: 0.05,
    delay,
  });
}

/** Crystal lights — bright clink + shine. */
export function playCrystalClink(delay = 0): void {
  const ctx = canPlay();
  if (!ctx) {
    return;
  }
  tone(ctx, {
    type: 'sine',
    frequency: 1240,
    endFrequency: 1860,
    duration: 0.16,
    gain: 0.07,
    delay,
    attack: 0.004,
  });
  tone(ctx, {
    type: 'sine',
    frequency: 2480,
    endFrequency: 3100,
    duration: 0.22,
    gain: 0.04,
    delay: delay + 0.02,
    attack: 0.004,
  });
  tone(ctx, {
    type: 'triangle',
    frequency: 620,
    endFrequency: 880,
    duration: 0.28,
    gain: 0.025,
    delay: delay + 0.04,
  });
  noiseBurst(ctx, {
    duration: 0.12,
    frequency: 2400,
    q: 6,
    gain: 0.03,
    delay: delay + 0.01,
  });
}

function isUiControl(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) {
    return null;
  }
  const control = target.closest(
    'button, [role="button"], .oma-btn, .oma-leaderboard-close, .oma-howto-start'
  );
  if (!(control instanceof HTMLElement)) {
    return null;
  }
  // Board tiles already play game SFX from the move handler.
  if (control.classList.contains('oma-tile')) {
    return null;
  }
  if (control.hasAttribute('disabled') || control.getAttribute('aria-disabled') === 'true') {
    return null;
  }
  return control;
}

/**
 * One listener for splash + game shells: unlock audio and tick every UI button.
 */
export function installGlobalUiSfx(): void {
  if (typeof document === 'undefined' || globalUiInstalled) {
    return;
  }
  globalUiInstalled = true;

  document.addEventListener(
    'pointerdown',
    () => {
      void unlockSfx();
    },
    { passive: true }
  );

  document.addEventListener(
    'click',
    (event) => {
      const control = isUiControl(event.target);
      if (!control) {
        return;
      }
      if (
        control.classList.contains('oma-btn--primary') ||
        control.classList.contains('oma-howto-start')
      ) {
        playUiConfirm();
        return;
      }
      playUiTap();
    },
    true
  );
}
