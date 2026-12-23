import Phaser from 'phaser';
import { flashAlpha, reducedFlash, type FlashLook } from '../comfort';
import { saves } from '../storage/saveStore';

/**
 * Every screen shake and screen flash goes through these, so the Reduce screen shake and Reduce
 * flashes settings (Options → Accessibility) apply everywhere (Milestone 5, D9). Read at the moment
 * of the effect, so a change in Options counts at once.
 */

/** Shakes the scene's camera, unless Reduce screen shake is on (then nothing moves). */
export function shakeCamera(scene: Phaser.Scene, durationMs: number, intensity: number): void {
  if (saves().settings.reduceShake) return;
  scene.cameras.main.shake(durationMs, intensity);
}

/**
 * Shakes the picture by up to `px` game pixels each way (the intro's cues), unless Reduce screen
 * shake is on. `decay`: the shake fades out evenly over its duration. A new shake replaces one still
 * running (the intro has a shake that starts the moment the one before it ends).
 */
export function shakeCameraPixels(scene: Phaser.Scene, durationMs: number, px: number, decay: boolean): void {
  if (saves().settings.reduceShake) return;
  const camera = scene.cameras.main;
  // Phaser's intensity is a share of the camera's size, each way: px / width moves it px pixels.
  const full = new Phaser.Math.Vector2(px / camera.width, px / camera.height);
  // Called every frame of the shake, before Phaser picks the frame's offset (Shake.js).
  const fade = (shaken: Phaser.Cameras.Scene2D.Camera, progress: number): void => {
    shaken.shakeEffect.intensity.set(full.x * (1 - progress), full.y * (1 - progress));
  };
  camera.shake(durationMs, full, true, decay ? fade : undefined);
}

/**
 * Flashes the screen in a colour (0xrrggbb). With Reduce flashes on, a soft wash instead: 30% of the
 * colour, fading out over 0.5 s.
 */
export function flashCamera(scene: Phaser.Scene, durationMs: number, color: number): void {
  if (!saves().settings.reduceFlashes) {
    scene.cameras.main.flash(durationMs, (color >> 16) & 0xff, (color >> 8) & 0xff, color & 0xff);
    return;
  }
  // Phaser's flash starts at the colour's full strength and fades, so that is what is reduced.
  drawFlash(scene, color, reducedFlash({ strength: 1, durationMs, decay: true }));
}

/**
 * A flash at a given strength that fades or holds (the intro's cues: Phaser's own flash always starts
 * at full strength). With Reduce flashes on, comfort.ts's reducedFlash(): at most 30%, always
 * fading, over at least 0.5 s.
 */
export function flashScreen(scene: Phaser.Scene, color: number, flash: FlashLook): void {
  drawFlash(scene, color, saves().settings.reduceFlashes ? reducedFlash(flash) : flash);
}

/** The colour over the whole camera, above everything, its opacity from flashAlpha() every frame. */
function drawFlash(scene: Phaser.Scene, color: number, flash: FlashLook): void {
  const camera = scene.cameras.main;
  // Filled at full strength: setAlpha() is the flash's opacity (the two would multiply).
  const wash = scene.add
    .rectangle(0, 0, camera.width, camera.height, color)
    .setAlpha(flashAlpha(flash, 0))
    .setOrigin(0)
    .setScrollFactor(0)
    .setDepth(Number.MAX_SAFE_INTEGER);
  scene.tweens.addCounter({
    from: 0,
    to: flash.durationMs,
    duration: flash.durationMs,
    onUpdate: (tween) => wash.setAlpha(flashAlpha(flash, tween.getValue() ?? flash.durationMs)),
    onComplete: () => wash.destroy(),
  });
}
