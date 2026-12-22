import type Phaser from 'phaser';
import { LAVA_SPREAD_SFX, STEP_VARIANTS, stepSfx } from '../assets/manifest';

/** The mix (CLAUDE.md, section 10): music 0.6 and ambience 0.4 live in music.ts. */
export const SFX_VOLUME = 0.8;
/** Footsteps play on every step, so they sit below the other effects. */
export const STEP_VOLUME = 0.5;

/** Any sound Phaser can make (Web Audio, HTML5 audio, or silence when there is no audio). */
export type GameSound = ReturnType<Phaser.Scene['sound']['add']>;

/**
 * Plays an effect once, if it has loaded. Effects load in the background after "Press any key"
 * (AssetScene), so a menu sound right at the start may be silent: that is fine, nothing waits
 * for it. `scene.sound` belongs to the whole game, so M (mute) silences these too.
 */
export function playSfx(scene: Phaser.Scene, name: string, volume = SFX_VOLUME, pan = 0): void {
  if (!scene.cache.audio.exists(name)) return;
  // Pan: −1 full left … 1 full right (Web Audio only; HTML5 audio ignores it).
  scene.sound.play(name, { volume, pan });
}

/** One footstep on a surface ('stone', 'water', ...): one of its three recordings at random. */
export function playStep(scene: Phaser.Scene, surface: string): void {
  playSfx(scene, stepSfx(surface, randomInt(STEP_VARIANTS) + 1), STEP_VOLUME);
}

/** One of the three lava spread sounds at random. */
export function playLavaSpread(scene: Phaser.Scene): void {
  playSfx(scene, LAVA_SPREAD_SFX[randomInt(LAVA_SPREAD_SFX.length)] ?? LAVA_SPREAD_SFX[0]);
}

/**
 * A looping effect (the lava flow), or null if it hasn't loaded. Sounds belong to the game, not
 * to a scene, so whoever starts a loop must stop and destroy it (MazeScene does on SHUTDOWN).
 */
export function startLoop(scene: Phaser.Scene, name: string, volume = SFX_VOLUME): GameSound | null {
  if (!scene.cache.audio.exists(name)) return null;
  const sound = scene.sound.add(name, { loop: true, volume });
  sound.play();
  return sound;
}

/**
 * Math.random() is fine here: which recording plays changes nothing in the rules, so it stays
 * out of core/ and its seeded generator.
 */
function randomInt(count: number): number {
  return Math.floor(Math.random() * count);
}
