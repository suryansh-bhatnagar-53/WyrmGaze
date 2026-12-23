import Phaser from 'phaser';
import { LAVA_SPREAD_SFX, STEP_VARIANTS, stepSfx } from '../assets/manifest';
import { saves } from '../storage/saveStore';
import { EFFECTS_LEVEL, FOOTSTEPS_LEVEL } from './mix';

/** Any sound Phaser can make (Web Audio, HTML5 audio, or silence when there is no audio). */
export type GameSound = ReturnType<Phaser.Scene['sound']['add']>;

/** An effect's volume after the player's effects slider (audio/mix.ts): `volume` is its volume at 100%. */
export function effectVolume(volume = EFFECTS_LEVEL): number {
  return volume * saves().settings.effectsVolume;
}

/**
 * Plays an effect once, if it has loaded. Effects load in the background after "Press any key"
 * (AssetScene), so a menu sound right at the start may be silent: that is fine, nothing waits
 * for it. `scene.sound` belongs to the whole game, so M (mute) and the master volume reach these too.
 */
export function playSfx(scene: Phaser.Scene, name: string, volume = EFFECTS_LEVEL, pan = 0): void {
  if (!scene.cache.audio.exists(name)) return;
  // Pan: −1 full left … 1 full right (Web Audio only; HTML5 audio ignores it).
  scene.sound.play(name, { volume: effectVolume(volume), pan });
}

/** One footstep on a surface ('stone', 'water', ...): one of its three recordings at random. */
export function playStep(scene: Phaser.Scene, surface: string): void {
  playSfx(scene, stepSfx(surface, randomInt(STEP_VARIANTS) + 1), FOOTSTEPS_LEVEL);
}

/** One of the three lava spread sounds at random. */
export function playLavaSpread(scene: Phaser.Scene): void {
  playSfx(scene, LAVA_SPREAD_SFX[randomInt(LAVA_SPREAD_SFX.length)] ?? LAVA_SPREAD_SFX[0]);
}

/**
 * A looping effect (the lava flow), or null if it hasn't loaded. Sounds belong to the game, not
 * to a scene, so whoever starts a loop must stop and destroy it (MazeScene does on SHUTDOWN).
 */
export function startLoop(scene: Phaser.Scene, name: string, volume = EFFECTS_LEVEL): GameSound | null {
  if (!scene.cache.audio.exists(name)) return null;
  const sound = scene.sound.add(name, { loop: true, volume: effectVolume(volume) });
  sound.play();
  // Remembered while it plays, so the effects slider reaches it at once (refreshLoopVolumes()).
  playingLoops.set(sound, volume);
  sound.once(Phaser.Sound.Events.DESTROY, () => playingLoops.delete(sound));
  return sound;
}

/** Every loop started with startLoop() and not yet destroyed, with its volume at 100%. */
const playingLoops = new Map<GameSound, number>();

/**
 * Puts the effects slider into playing loops (the lava flow under the pause menu, the coin's
 * heartbeat): one-shot effects read it as they start. applyAudio() calls this after every change.
 */
export function refreshLoopVolumes(): void {
  for (const [sound, volume] of playingLoops) sound.setVolume(effectVolume(volume));
}

/**
 * Math.random() is fine here: which recording plays changes nothing in the rules, so it stays
 * out of core/ and its seeded generator.
 */
function randomInt(count: number): number {
  return Math.floor(Math.random() * count);
}
