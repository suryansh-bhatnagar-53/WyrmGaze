/**
 * The mix (CLAUDE.md section 10) and the player's volume settings on top of it. No Phaser here, so
 * it is unit-tested; AssetScene applies it (audio/applyAudio.ts) and playSfx() reads the effects share.
 *
 * Each channel has its level in the mix; the player's slider for it is a share of that level, so at
 * 100% everything sounds as it did before settings existed. The master slider is Phaser's global
 * volume, so it reaches every sound at once, playing or not.
 */
import type { Settings } from '../../core/save';

/** The music's level in the mix. */
export const MUSIC_LEVEL = 0.6;
/** The cave's ambience. */
export const AMBIENCE_LEVEL = 0.4;
/** An effect's usual volume (a call may ask for its own, e.g. the drakes' steps in Lights Out). */
export const EFFECTS_LEVEL = 0.8;
/** Footsteps play on every step, so they sit below the other effects. */
export const FOOTSTEPS_LEVEL = 0.5;

export interface Mix {
  /** Phaser's global volume. */
  readonly master: number;
  /** The music and ambience channels' volumes. */
  readonly music: number;
  readonly ambience: number;
  /** Each effect's own volume is multiplied by this. */
  readonly effectsShare: number;
  readonly muted: boolean;
}

export function mixFor(settings: Settings): Mix {
  return {
    master: settings.masterVolume,
    music: MUSIC_LEVEL * settings.musicVolume,
    ambience: AMBIENCE_LEVEL * settings.ambienceVolume,
    effectsShare: settings.effectsVolume,
    muted: settings.muted,
  };
}
