import Phaser from 'phaser';
import { samePoint, type Point } from '../../core/grid';
import type { MazeSim } from '../../core/mazeSim';
import { drawnPosition } from '../../core/mover';
import { huntersInEarshot, type LightsOutParams } from '../../core/trials/lightsOut';
import { DRAKE_STEP_SFX, MAZE_ART_WIDTH, SFX } from '../assets/manifest';
import { playSfx } from '../audio/sfx';
import { TILE_SIZE } from '../display';
import {
  drakeStepPan,
  drakeStepVolume,
  hunterVisibility,
  lightsGoOutOn,
  lightsOutDarkness,
} from '../lightsOutTimeline';
import type { Rgb } from './light';
import type { LitMaze } from './mazeLighting';
import { tileCenter, type MazeLayout } from './mazeView';
import { SOFT_GLOW_KEY, TRIAL_OVERLAY_DEPTH, makeSoftGlowTexture } from './trialArt';
import type { TrialView } from './trialView';

/**
 * Lights Out on screen and in the ears. The darkness itself is the lit maze's (mazeLighting.ts
 * setDarkness: the shader keeps only the torch, the lava, a faint ambient and the exit's glow);
 * hunters fade with the light where they stand (MazeScene passes hunterVisibility to the actor
 * view); the nearest hunters' steps are heard. When does what: lightsOutTimeline.ts.
 *
 * Without the shader (the Canvas renderer, or a maze drawn from placeholder blocks) a black
 * overlay with a hole round the hero stands in for the darkness, and a glow marks the exit.
 */

const DARK_KEY = 'lights-out-dark';
/** The fallback's hole: clear to 3.5 tiles from the hero, black from 5.25. */
const CLEAR_RADIUS_PX = 3.5 * TILE_SIZE;
const BLACK_RADIUS_PX = 5.25 * TILE_SIZE;
/** The overlay is twice the maze's width each way, so it covers the maze wherever the hero is. */
const DARK_SIZE_PX = 2 * MAZE_ART_WIDTH;
const EXIT_GLOW = 0xffd88a;

export function createLightsOutView(
  scene: Phaser.Scene,
  params: LightsOutParams,
  layout: MazeLayout,
  litMaze: LitMaze | null,
): TrialView {
  const shaderDark = litMaze?.lit === true;
  let darkness = 0;
  // Each hunter's last target tile: when it changes, the hunter has started a step.
  const lastTarget = new Map<string, Point>();

  let overlay: Phaser.GameObjects.Image | null = null;
  let exitGlow: Phaser.GameObjects.Image | null = null;
  if (!shaderDark) {
    makeDarkTexture(scene);
    makeSoftGlowTexture(scene);
    overlay = scene.add.image(0, 0, DARK_KEY).setDisplaySize(DARK_SIZE_PX, DARK_SIZE_PX).setDepth(TRIAL_OVERLAY_DEPTH).setAlpha(0);
  }

  return {
    afterTick(sim: MazeSim): void {
      if (lightsGoOutOn(sim.elapsedTicks)) playSfx(scene, SFX.lightsOut);

      const stepping = new Set<string>();
      for (const hunter of sim.hunters) {
        const before = lastTarget.get(hunter.id);
        if (before && !samePoint(before, hunter.to)) stepping.add(hunter.id);
        lastTarget.set(hunter.id, hunter.to);
      }
      if (stepping.size === 0) return;

      const heroX = drawnPosition(sim.hero).x;
      for (const heard of huntersInEarshot(sim, params.hearSteps, params.hearNearest)) {
        if (!stepping.has(heard.hunterId)) continue;
        const hunter = sim.hunters.find((candidate) => candidate.id === heard.hunterId);
        if (!hunter) continue;
        const name = DRAKE_STEP_SFX[Math.floor(Math.random() * DRAKE_STEP_SFX.length)] ?? DRAKE_STEP_SFX[0];
        playSfx(scene, name, drakeStepVolume(heard.steps, params.hearSteps), drakeStepPan(drawnPosition(hunter).x, heroX));
      }
    },

    update(sim: MazeSim): void {
      darkness = lightsOutDarkness(sim.elapsedTicks);
      if (shaderDark) {
        litMaze?.setDarkness(darkness);
        return;
      }
      const hero = tileCenter(layout, drawnPosition(sim.hero));
      overlay?.setPosition(hero.x, hero.y).setAlpha(darkness);
      if (!exitGlow) {
        // Made on the first frame, after the overlay, so it shows through the dark.
        const exit = tileCenter(layout, sim.maze.exit);
        exitGlow = scene.add
          .image(exit.x, exit.y, SOFT_GLOW_KEY)
          .setDisplaySize(3 * TILE_SIZE, 3 * TILE_SIZE)
          .setTint(EXIT_GLOW)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(TRIAL_OVERLAY_DEPTH);
      }
      exitGlow.setAlpha(0.8 * darkness);
    },

    // With the shader, light under the threshold hides a hunter. Without it, every light is
    // [1, 1, 1] (drawn unlit), so every hunter is drawn and the overlay covers the far ones.
    hunterVisibility: (light: Rgb): number => hunterVisibility(light, darkness),
  };
}

/** Black, with a soft round hole in the middle (the fallback darkness). Made once per game. */
function makeDarkTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(DARK_KEY)) return;
  const size = 128;
  const pxPerTexel = DARK_SIZE_PX / size;
  const texture = scene.textures.createCanvas(DARK_KEY, size, size);
  if (!texture) return;
  const context = texture.getContext();
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const distancePx = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) * pxPerTexel;
      const t = Math.min(1, Math.max(0, (distancePx - CLEAR_RADIUS_PX) / (BLACK_RADIUS_PX - CLEAR_RADIUS_PX)));
      context.fillStyle = `rgba(0, 0, 0, ${t.toFixed(3)})`;
      context.fillRect(x, y, 1, 1);
    }
  }
  texture.refresh();
  texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
}
