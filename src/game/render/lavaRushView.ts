import Phaser from 'phaser';
import type { Point } from '../../core/grid';
import type { MazeSim } from '../../core/mazeSim';
import type { LavaRush } from '../../core/trials/lavaRush';
import { SFX } from '../assets/manifest';
import { REDUCED_GLOW } from '../comfort';
import { TILE_SIZE, type Rect } from '../display';
import { beamAppearsOn, beamStrength, countdownDigit, ventGlow } from '../lavaRushTimeline';
import { saves } from '../storage/saveStore';
import { addText } from '../ui/text';
import { tileCenter, type MazeLayout } from './mazeView';
import { SOFT_GLOW_KEY, TRIAL_OVERLAY_DEPTH, makeSoftGlowTexture } from './trialArt';
import type { PlayEffect, TrialView } from './trialView';

/**
 * Lava Rush on screen: the beam of light over the exit, the vents' glow, and the big 5-4-3-2-1
 * countdown with its ticks. When each shows comes from lavaRushTimeline.ts (the rules' clock);
 * this file only draws. The beam and the glow are drawn in code (no art in the pack): a shaft of
 * light falling onto the exit, a soft glow around it, three rings when it appears, and a soft
 * orange glow on each vent, all added on top (ADD blend), so the camera's bloom makes them shine.
 * (The study readout, "MOVE WHEN READY 0:15", is the HUD's, or the card demo's.)
 */

const SHAFT_KEY = 'lava-rush-shaft';
const GLOW_KEY = 'lava-rush-glow';
/** Warm white, like the torches' light but paler. */
const BEAM_RGB = [255, 236, 190] as const;
const BEAM_COLOR = 0xffecbe;
const SHAFT_WIDTH = 20;
const GLOW_SIZE = 6 * TILE_SIZE;
const RING_RADIUS = 5 * TILE_SIZE;
const RING_DELAYS_MS = [0, 200, 400] as const;
/**
 * The digits are the heading font (Cinzel Bold 16 px, with its dark outline) at 3×: a whole number,
 * so each font pixel is a 3 × 3 block once the pop settles.
 */
const DIGIT_SCALE = 3;
/** Each new digit starts this much bigger, shrinks to its size, then fades so it doesn't hide the maze. */
const DIGIT_POP_SCALE = 1.6;
/** The vents' glow: the lava's own orange, about two tiles across. */
const VENT_GLOW_COLOR = 0xff6a20;
const VENT_GLOW_SIZE = 2.5 * TILE_SIZE;

export function createLavaRushView(
  scene: Phaser.Scene,
  rush: LavaRush,
  layout: MazeLayout,
  exit: Point,
  vents: readonly Point[],
  frame: Rect,
  play: PlayEffect,
): TrialView {
  makeBeamTextures(scene);
  makeSoftGlowTexture(scene);
  // Made before the actors (createTrialView), at the usual depth: they walk over the glow.
  const ventGlows = vents.map((vent) => {
    const at = tileCenter(layout, vent);
    return scene.add
      .image(at.x, at.y, SOFT_GLOW_KEY)
      .setDisplaySize(VENT_GLOW_SIZE, VENT_GLOW_SIZE)
      .setTint(VENT_GLOW_COLOR)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0);
  });

  const centre = tileCenter(layout, exit);
  // The shaft falls from the top of the maze onto the exit tile (it would only be hidden under
  // the HUD above that).
  const shaftBottom = centre.y + TILE_SIZE / 2;
  const shaftHeight = Math.max(2 * TILE_SIZE, shaftBottom - layout.top);
  const shaft = scene.add
    .image(centre.x, shaftBottom, SHAFT_KEY)
    .setOrigin(0.5, 1)
    .setDisplaySize(SHAFT_WIDTH, shaftHeight)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setDepth(TRIAL_OVERLAY_DEPTH)
    .setAlpha(0);
  const glow = scene.add
    .image(centre.x, centre.y, GLOW_KEY)
    .setDisplaySize(GLOW_SIZE, GLOW_SIZE)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setDepth(TRIAL_OVERLAY_DEPTH)
    .setAlpha(0);

  // The digit sits in the middle of the frame (the play area below the HUD), over everything else.
  const digit = addText(scene, frame.x + frame.width / 2, frame.y + frame.height / 2, '', 'heading', '#ffe6a8')
    .setScale(DIGIT_SCALE)
    .setOrigin(0.5)
    .setDepth(TRIAL_OVERLAY_DEPTH)
    .setVisible(false);
  /** The digit on screen (update(), once a frame) and the last one ticked (afterTick(), once a tick). */
  let shownDigit: number | null = null;
  let tickedDigit: number | null = null;

  /** The beam appears: the rings go out from the exit. */
  function reveal(): void {
    play(SFX.beamReveal);
    // Reduce flashes (D9): the rings at half strength.
    const strength = saves().settings.reduceFlashes ? REDUCED_GLOW : 1;
    for (const delay of RING_DELAYS_MS) {
      const ring = scene.add.circle(centre.x, centre.y, RING_RADIUS).setStrokeStyle(2, BEAM_COLOR).setScale(0.05).setAlpha(strength);
      ring.setBlendMode(Phaser.BlendModes.ADD).setDepth(TRIAL_OVERLAY_DEPTH);
      scene.tweens.add({
        targets: ring,
        scale: 1,
        alpha: 0,
        delay,
        duration: 700,
        onComplete: () => ring.destroy(),
      });
    }
  }

  return {
    afterTick(sim: MazeSim): void {
      if (beamAppearsOn(sim.elapsedTicks)) reveal();
      // The countdown's tick, once per digit (5 as it starts, then each second), on the rules' clock.
      const next = countdownDigit(rush, sim);
      if (next !== null && next !== tickedDigit) play(SFX.timerTick);
      tickedDigit = next;
    },

    update(sim: MazeSim): void {
      const strength = beamStrength(sim.elapsedTicks, sim.lavaStartTick, saves().settings.reduceFlashes);
      shaft.setAlpha(strength);
      glow.setAlpha(strength);
      const vent = ventGlow(rush, sim);
      for (const ventGlowImage of ventGlows) ventGlowImage.setAlpha(vent);

      const next = countdownDigit(rush, sim);
      if (next === shownDigit) return;
      shownDigit = next;
      scene.tweens.killTweensOf(digit);
      if (next === null) {
        digit.setVisible(false);
        return;
      }
      digit.setText(String(next)).setVisible(true).setAlpha(1).setScale(DIGIT_SCALE * DIGIT_POP_SCALE);
      scene.tweens.add({ targets: digit, scale: DIGIT_SCALE, duration: 200, ease: 'Back.Out' });
      scene.tweens.add({ targets: digit, alpha: 0.2, delay: 450, duration: 450 });
    },
  };
}

/**
 * Two small textures, made once per game and stretched when drawn (smoothed, not pixelated):
 * the shaft, brightest in the middle and towards the bottom, and a round glow.
 */
function makeBeamTextures(scene: Phaser.Scene): void {
  const [r, g, b] = BEAM_RGB;
  if (!scene.textures.exists(SHAFT_KEY)) {
    const width = 16;
    const height = 64;
    const shaft = scene.textures.createCanvas(SHAFT_KEY, width, height);
    if (shaft) {
      const context = shaft.getContext();
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const across = 1 - Math.abs(x + 0.5 - width / 2) / (width / 2);
          const down = 0.3 + 0.7 * (y / (height - 1));
          context.fillStyle = `rgba(${r}, ${g}, ${b}, ${(across * across * down).toFixed(3)})`;
          context.fillRect(x, y, 1, 1);
        }
      }
      shaft.refresh();
      shaft.setFilter(Phaser.Textures.FilterMode.LINEAR);
    }
  }
  if (!scene.textures.exists(GLOW_KEY)) {
    const size = 64;
    const glow = scene.textures.createCanvas(GLOW_KEY, size, size);
    if (glow) {
      const context = glow.getContext();
      const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.9)`);
      gradient.addColorStop(0.35, `rgba(${r}, ${g}, ${b}, 0.35)`);
      gradient.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
      context.fillStyle = gradient;
      context.fillRect(0, 0, size, size);
      glow.refresh();
      glow.setFilter(Phaser.Textures.FilterMode.LINEAR);
    }
  }
}
