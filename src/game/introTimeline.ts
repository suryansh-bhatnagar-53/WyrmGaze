/**
 * The intro (Milestone 5, phase 5; D1) as data and plain functions: the cues file (the shakes and
 * flashes that aren't baked into the video), which cues are due, how the soundtrack follows the
 * video, when the intro may start and when the skip hint shows. IntroScene feeds it the video's clock.
 *
 * No Phaser here, so it is unit-tested (tests/game/introTimeline.test.ts; the real cues file is
 * read in tests/game/assets.test.ts).
 */

/** A screen shake: `px` is how far the picture moves each way, in game pixels (ASSETS.md, "The intro"). */
export interface ShakeCue {
  readonly kind: 'shake';
  /** Seconds from the start of intro.mp4. */
  readonly atS: number;
  readonly durationS: number;
  readonly px: number;
  /** True: it fades out evenly over its duration. False: it holds, then stops. */
  readonly decay: boolean;
}

/** A screen flash: the colour over the picture at `strength` opacity (its peak). */
export interface FlashCue {
  readonly kind: 'flash';
  readonly atS: number;
  readonly durationS: number;
  readonly strength: number;
  /** 0xrrggbb. */
  readonly color: number;
  readonly decay: boolean;
}

export type IntroCue = ShakeCue | FlashCue;

/** A file the intro needs, as AssetScene sees it. */
export type FileState = 'loading' | 'ready' | 'failed';

/** How long the skip key must be held (D1: "hold Space to skip"). */
export const SKIP_HOLD_MS = 1000;

/**
 * The skip hint, top right (the video's dialogue boxes run along the bottom): the bar (it fills while
 * the key is held) `margin` px from the right and top edges, the words `gap` px left of it (a test
 * checks the longest key names fit).
 */
export const SKIP_BAR = { width: 80, height: 4, margin: 12, gap: 6 } as const;

/** The skip hint shows for this long after the video starts and after any key press, then fades. */
export const SKIP_HINT_SHOW_MS = 4000;
export const SKIP_HINT_FADE_MS = 400;

/** The poster fades out before the video starts (the video itself fades in from black, ASSETS.md). */
export const POSTER_FADE_MS = 400;

/** "Loading…" for this long at most: then the game goes on to maze 1, as if the video had failed. */
export const INTRO_LOAD_GIVE_UP_MS = 30_000;

/**
 * How far the soundtrack and the video may drift apart, in seconds, before the soundtrack is put
 * right. Lip sync starts to look wrong at about a fifth of a second; a smaller margin would make the
 * soundtrack jump (each correction is a small skip in the sound) more often than it helps.
 */
export const MAX_DRIFT_S = 0.2;

/**
 * Reads intro_cues.json: `{ events: [{ t, kind, dur, px?, strength?, color?, decay }] }`, sorted by
 * time. A broken file throws with a clear message (IntroScene then plays the intro without cues).
 */
export function readIntroCues(json: unknown): IntroCue[] {
  if (!isRecord(json) || !Array.isArray(json.events)) throw new Error('intro_cues.json: expected { events: [...] }');
  const cues = json.events.map((event: unknown, index): IntroCue => {
    const where = `intro_cues.json: event ${index}`;
    if (!isRecord(event)) throw new Error(`${where} must be an object`);
    const atS = event.t;
    const durationS = event.dur;
    const decay = event.decay;
    if (typeof atS !== 'number' || !Number.isFinite(atS) || atS < 0) throw new Error(`${where}: "t" must be a time in seconds`);
    if (typeof durationS !== 'number' || !Number.isFinite(durationS) || durationS <= 0) throw new Error(`${where}: "dur" must be more than 0`);
    if (typeof decay !== 'boolean') throw new Error(`${where}: "decay" must be true or false`);
    if (event.kind === 'shake') {
      const px = event.px;
      if (typeof px !== 'number' || !Number.isFinite(px) || px <= 0) throw new Error(`${where}: a shake needs "px" above 0`);
      return { kind: 'shake', atS, durationS, px, decay };
    }
    if (event.kind === 'flash') {
      const strength = event.strength;
      if (typeof strength !== 'number' || !(strength > 0 && strength <= 1)) throw new Error(`${where}: a flash needs "strength" from 0 to 1`);
      if (typeof event.color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(event.color)) throw new Error(`${where}: a flash needs "color" as "#rrggbb"`);
      return { kind: 'flash', atS, durationS, strength, color: parseInt(event.color.slice(1), 16), decay };
    }
    throw new Error(`${where}: "kind" must be "shake" or "flash"`);
  });
  return cues.sort((a, b) => a.atS - b.atS);
}

/**
 * The cues to start now: those that begin after `fromS` and no later than `nowS` (video seconds; the
 * scene passes the time it asked last), leaving out any that would already be over (after a jump).
 * Start with `fromS` below 0, so a cue at 0 s plays.
 */
export function cuesDue(cues: readonly IntroCue[], fromS: number, nowS: number): IntroCue[] {
  return cues.filter((cue) => cue.atS > fromS && cue.atS <= nowS && nowS < cue.atS + cue.durationS);
}

/** What keeping the soundtrack with the video needs this frame. */
export type SoundtrackFix =
  | { readonly kind: 'none' }
  /** The video fell behind (it is buffering, or paused): the soundtrack waits for it. */
  | { readonly kind: 'wait' }
  /** The video has caught up with the waiting soundtrack: it plays on from the video's time. */
  | { readonly kind: 'resume'; readonly atS: number }
  /** The soundtrack fell behind (it was held up while the video went on): it jumps to the video. */
  | { readonly kind: 'jump'; readonly toS: number };

/**
 * The video is the clock (the player watches it, and its time drives the cues); the soundtrack
 * follows. `waiting`: the soundtrack is paused by an earlier `wait`.
 */
export function soundtrackFix(videoS: number, soundS: number, waiting: boolean): SoundtrackFix {
  if (waiting) return videoS >= soundS ? { kind: 'resume', atS: videoS } : { kind: 'none' };
  if (soundS - videoS > MAX_DRIFT_S) return { kind: 'wait' };
  if (videoS - soundS > MAX_DRIFT_S) return { kind: 'jump', toS: videoS };
  return { kind: 'none' };
}

/** What the intro waits for before it starts (the screen shows the poster and "Loading…" meanwhile). */
export interface IntroReadiness {
  /** The video can play to the end without stopping to buffer (the browser's `canplaythrough`). */
  readonly videoCanPlay: boolean;
  readonly soundtrack: FileState;
  readonly cues: FileState;
  /** The title theme has faded out (the music rule: one track at a time). */
  readonly musicQuiet: boolean;
}

/** A soundtrack or cues file that failed doesn't hold the intro up: it plays without them. */
export function introCanStart(ready: IntroReadiness): boolean {
  return ready.videoCanPlay && ready.soundtrack !== 'loading' && ready.cues !== 'loading' && ready.musicQuiet;
}

/** The skip hint's opacity, `msSinceShown` after the video started or a key was pressed: shown, then fading out. */
export function skipHintAlpha(msSinceShown: number): number {
  if (msSinceShown < SKIP_HINT_SHOW_MS) return 1;
  return Math.max(0, 1 - (msSinceShown - SKIP_HINT_SHOW_MS) / SKIP_HINT_FADE_MS);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
