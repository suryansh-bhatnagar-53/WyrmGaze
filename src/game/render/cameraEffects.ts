import Phaser from 'phaser';
import { REDUCED_FLASH_ALPHA, REDUCED_FLASH_MS } from '../comfort';
import { saves } from '../storage/saveStore';

/**
 * Every screen shake and screen flash goes through these two, so the Reduce screen shake and Reduce
 * flashes settings (Options → Accessibility) apply everywhere (Milestone 5, D9). Read at the moment
 * of the effect, so a change in Options counts at once.
 */

/** Shakes the scene's camera, unless Reduce screen shake is on (then nothing moves). */
export function shakeCamera(scene: Phaser.Scene, durationMs: number, intensity: number): void {
  if (saves().settings.reduceShake) return;
  scene.cameras.main.shake(durationMs, intensity);
}

/**
 * Flashes the screen in a colour (0xrrggbb). With Reduce flashes on, a soft wash instead: 30% of the
 * colour, fading out over 0.5 s.
 */
export function flashCamera(scene: Phaser.Scene, durationMs: number, color: number): void {
  const camera = scene.cameras.main;
  if (!saves().settings.reduceFlashes) {
    camera.flash(durationMs, (color >> 16) & 0xff, (color >> 8) & 0xff, color & 0xff);
    return;
  }
  const wash = scene.add
    .rectangle(0, 0, camera.width, camera.height, color, REDUCED_FLASH_ALPHA)
    .setOrigin(0)
    .setScrollFactor(0)
    .setDepth(Number.MAX_SAFE_INTEGER);
  scene.tweens.add({ targets: wash, alpha: 0, duration: REDUCED_FLASH_MS, onComplete: () => wash.destroy() });
}
