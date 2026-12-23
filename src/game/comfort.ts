/**
 * The comfort settings' rules (Options → Accessibility; Milestone 5, D9 and D11), as plain numbers and
 * functions. render/cameraEffects.ts, the coin, The Gaze's edge, Sealed Gate, Lava Rush and Lights
 * Out read them.
 *
 * No Phaser here, so it is unit-tested (tests/game/comfort.test.ts and the timelines' tests).
 */
import type { Settings, SoundCueMode } from '../core/save';

/** Reduce flashes: a screen flash becomes a 30% wash that fades out over 0.5 s (D9). */
export const REDUCED_FLASH_ALPHA = 0.3;
export const REDUCED_FLASH_MS = 500;

/** Reduce flashes: the coin changes face at most this many times a second (D9). */
export const MAX_FACE_CHANGES_PER_SECOND = 3;

/** Reduce flashes: the seal breaking, a rune's ring and the beam's rings at this share of their strength. */
export const REDUCED_GLOW = 0.5;

/**
 * A screen flash: its colour's opacity at the start (`strength`), how long it lasts, and whether it
 * fades out evenly over that time (`decay`) or holds and then goes.
 */
export interface FlashLook {
  readonly strength: number;
  readonly durationMs: number;
  readonly decay: boolean;
}

/**
 * What Reduce flashes makes of a flash: never more than 30% of the colour, always fading, and over
 * at least 0.5 s. A full-strength game flash (a maze clear) becomes the 30% wash over 0.5 s; the
 * intro's weaker cues keep their own strength but never start or end suddenly.
 */
export function reducedFlash(flash: FlashLook): FlashLook {
  return {
    strength: Math.min(flash.strength, REDUCED_FLASH_ALPHA),
    durationMs: Math.max(flash.durationMs, REDUCED_FLASH_MS),
    decay: true,
  };
}

/** How strong a flash is `elapsedMs` after it starts (what cameraEffects.ts draws). */
export function flashAlpha(flash: FlashLook, elapsedMs: number): number {
  if (elapsedMs < 0 || elapsedMs >= flash.durationMs) return 0;
  return flash.decay ? flash.strength * (1 - elapsedMs / flash.durationMs) : flash.strength;
}

/** Whether the player can hear the effects: not muted, and neither the master nor the effects slider at 0. */
export function effectsAudible(settings: Pick<Settings, 'muted' | 'masterVolume' | 'effectsVolume'>): boolean {
  return !settings.muted && settings.masterVolume > 0 && settings.effectsVolume > 0;
}

/** Whether Lights Out shows its visual sound cues: "Auto" shows them whenever the sound is off (D11). */
export function soundCuesOn(mode: SoundCueMode, audible: boolean): boolean {
  return mode === 'on' || (mode === 'auto' && !audible);
}
