/**
 * The SURYABIT GAMES logo (Boot, step 2) as one pure function of time, like the ladder's timeline:
 * LogoScene only feeds it the milliseconds since the logo started. No Phaser, unit-tested.
 *
 * The sting (`logo_sting`, 1.6 s) strikes a match at 0 s and the torch catches with a whoomp at
 * 0.12 s (tools/audio/sfx_m5.py). So the logo starts black, fades in as the torch catches, flickers
 * with the pack's four frames (their own durations, looping: 140, 110, 150 and 120 ms in
 * suryabit_logo_flicker.json's meta.frameDurationsMs), and fades out after about 2 s.
 */

/** Black while the match is struck; the logo fades in as the torch catches. */
export const LOGO_FADE_IN_AT_MS = 120;
export const LOGO_FADE_IN_MS = 180;
/** Then the fade out, after the sting's crackle has died down (it ends at 1.6 s). */
export const LOGO_FADE_OUT_AT_MS = 1900;
export const LOGO_FADE_OUT_MS = 300;
/** When the logo is over and the disclaimer comes. */
export const LOGO_END_MS = LOGO_FADE_OUT_AT_MS + LOGO_FADE_OUT_MS;

export interface LogoMoment {
  /** Which flicker frame shows (0 … frames − 1). */
  readonly frame: number;
  /** 0 (black) … 1. */
  readonly alpha: number;
  /** True once the logo is over. */
  readonly done: boolean;
}

/** The logo `ms` after it started (the frames loop for as long as it shows). */
export function logoMoment(ms: number, frameDurationsMs: readonly number[]): LogoMoment {
  const t = Math.max(0, ms);
  return { frame: flickerFrame(t, frameDurationsMs), alpha: logoAlpha(t), done: t >= LOGO_END_MS };
}

function logoAlpha(t: number): number {
  if (t < LOGO_FADE_IN_AT_MS) return 0;
  if (t < LOGO_FADE_IN_AT_MS + LOGO_FADE_IN_MS) return (t - LOGO_FADE_IN_AT_MS) / LOGO_FADE_IN_MS;
  if (t < LOGO_FADE_OUT_AT_MS) return 1;
  return Math.max(0, 1 - (t - LOGO_FADE_OUT_AT_MS) / LOGO_FADE_OUT_MS);
}

function flickerFrame(t: number, durations: readonly number[]): number {
  const cycle = durations.reduce((sum, duration) => sum + duration, 0);
  let into = t % cycle;
  for (let frame = 0; frame < durations.length; frame++) {
    into -= durations[frame] ?? 0;
    if (into < 0) return frame;
  }
  return durations.length - 1;
}

/**
 * The flicker's frame durations, from its atlas JSON's `meta` (Phaser keeps it as the texture's
 * customData.meta). Throws, saying what is wrong, unless it is a list of positive numbers.
 */
export function readFrameDurations(meta: unknown): number[] {
  const durations = typeof meta === 'object' && meta !== null ? (meta as Record<string, unknown>)['frameDurationsMs'] : undefined;
  if (!Array.isArray(durations) || durations.length === 0) throw new Error('logo flicker: meta.frameDurationsMs must be a list of durations');
  return durations.map((duration, index) => {
    if (typeof duration !== 'number' || !(duration > 0)) throw new Error(`logo flicker: meta.frameDurationsMs[${index}] must be more than 0`);
    return duration;
  });
}
