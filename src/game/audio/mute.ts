import Phaser from 'phaser';
import { onAction } from '../input/actions';

/**
 * Whether the game is muted. We keep this ourselves instead of reading
 * Phaser's `sound.mute` getter: that getter reads the audio graph's gain,
 * which only changes once the browser's audio thread has run (and not at all
 * while audio is still locked), so reading it straight after setting it can
 * return the old value. Milestone 5 stores this in the saved settings.
 */
let muted = false;

export function isMuted(): boolean {
  return muted;
}

/**
 * Lets the M key toggle mute on this scene.
 * `scene.sound` belongs to the whole game, so muting here mutes everything.
 * Phaser then emits GLOBAL_MUTE with the new value, which the HUD listens for.
 */
export function enableMuteKey(scene: Phaser.Scene): void {
  onAction(scene, 'mute', () => {
    muted = !muted;
    scene.sound.mute = muted;
  });
}
