import Phaser from 'phaser';
import { onAction } from '../input/actions';
import { saves } from '../storage/saveStore';

/**
 * Whether the game is muted: a saved setting (Milestone 5), so it carries over to the next visit.
 * Read from the save, not from Phaser's `sound.mute` getter: that getter reads the audio graph's
 * gain, which only changes once the browser's audio thread has run (and not at all while audio is
 * still locked), so reading it straight after setting it can return the old value. AssetScene sets
 * Phaser's mute from the setting (audio/applyAudio.ts).
 */
export function isMuted(): boolean {
  return saves().settings.muted;
}

/**
 * Lets the mute key (M unless rebound) toggle mute on this scene. Muting is game-wide: AssetScene
 * applies the setting to Phaser's sound manager; the HUD reads the setting every frame.
 */
export function enableMuteKey(scene: Phaser.Scene): void {
  onAction(scene, 'mute', () => saves().updateSettings({ muted: !isMuted() }));
}
