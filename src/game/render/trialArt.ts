import Phaser from 'phaser';

/**
 * What the final trials still draw in code (their sprites are asset pack v1.6's sprites/trial,
 * hud/runes and the eyes' Gaze frames): effects with no pixel art, such as soft glows (made once
 * per game as a small canvas texture) and rings.
 */

/**
 * Drawn over the actors: the beam, the countdown digits, the Gaze's red edge, Lights Out's
 * fallback darkness. Everything else a trial draws (runes, the seal) is made before the actors,
 * so they walk over it.
 */
export const TRIAL_OVERLAY_DEPTH = 10;

/** A soft white glow (bright middle, clear edge), tinted when used. */
export const SOFT_GLOW_KEY = 'trial-soft-glow';

export function makeSoftGlowTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(SOFT_GLOW_KEY)) return;
  const size = 64;
  const texture = scene.textures.createCanvas(SOFT_GLOW_KEY, size, size);
  if (!texture) return;
  const context = texture.getContext();
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255, 255, 255, 0.9)');
  gradient.addColorStop(0.35, 'rgba(255, 255, 255, 0.3)');
  gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  texture.refresh();
  // Stretched when drawn, so smooth it (the game is pixelArt otherwise).
  texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
}

/**
 * A ring that grows from a point and fades (a pickup, the gate opening). `strength` is its starting
 * alpha (Reduce flashes halves it: comfort.ts REDUCED_GLOW).
 */
export function burstRing(scene: Phaser.Scene, x: number, y: number, radius: number, color: number, delayMs = 0, strength = 1): void {
  const ring = scene.add.circle(x, y, radius).setStrokeStyle(2, color).setScale(0.1).setAlpha(strength);
  ring.setBlendMode(Phaser.BlendModes.ADD).setDepth(TRIAL_OVERLAY_DEPTH);
  scene.tweens.add({
    targets: ring,
    scale: 1,
    alpha: 0,
    delay: delayMs,
    duration: 500,
    onComplete: () => ring.destroy(),
  });
}
