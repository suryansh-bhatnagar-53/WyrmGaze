import Phaser from 'phaser';
import type { MazeSim, SimEvent } from '../../core/mazeSim';
import type { TheGaze } from '../../core/trials/theGaze';
import { SFX } from '../assets/manifest';
import { playSfx } from '../audio/sfx';
import { GAME_HEIGHT, GAME_WIDTH, HUD_HEIGHT } from '../display';
import { gazeEdgeAlpha } from '../gazeTimeline';
import { TRIAL_OVERLAY_DEPTH } from './trialArt';
import type { TrialView } from './trialView';

/**
 * The Gaze on screen, in the maze: a red edge round the play area while the eyes are open, that
 * swells once when the hero is seen (gazeTimeline.ts says how strong), and the two sounds.
 * The eyes themselves are in the HUD (HudScene).
 */

const EDGE_KEY = 'gaze-edge';
const EDGE_RED = [200, 24, 32] as const;

export function createGazeView(scene: Phaser.Scene, gaze: TheGaze): TrialView {
  makeEdgeTexture(scene);
  const edge = scene.add
    .image(0, HUD_HEIGHT, EDGE_KEY)
    .setOrigin(0)
    .setDisplaySize(GAME_WIDTH, GAME_HEIGHT - HUD_HEIGHT)
    .setDepth(TRIAL_OVERLAY_DEPTH)
    .setAlpha(0);

  return {
    afterTick(_sim: MazeSim, events: readonly SimEvent[]): void {
      for (const event of events) {
        if (event.type === 'gazeWarning') playSfx(scene, SFX.gazeWarning);
        if (event.type === 'gazeSpotted') playSfx(scene, SFX.gazeSpotted);
      }
    },

    update(sim: MazeSim): void {
      edge.setAlpha(gazeEdgeAlpha(gaze, sim.elapsedTicks));
    },
  };
}

/**
 * Red at the edges, clear in the middle: the alpha grows with the distance into the border band
 * (the nearer edge counts), so the corners are no brighter than the sides. Small and stretched.
 */
function makeEdgeTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(EDGE_KEY)) return;
  const width = 96;
  const height = 48;
  const band = 14;
  const texture = scene.textures.createCanvas(EDGE_KEY, width, height);
  if (!texture) return;
  const context = texture.getContext();
  const [r, g, b] = EDGE_RED;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const fromEdge = Math.min(x + 0.5, y + 0.5, width - x - 0.5, height - y - 0.5);
      const strength = Math.max(0, 1 - fromEdge / band);
      if (strength === 0) continue;
      context.fillStyle = `rgba(${r}, ${g}, ${b}, ${(strength * strength).toFixed(3)})`;
      context.fillRect(x, y, 1, 1);
    }
  }
  texture.refresh();
  texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
}
