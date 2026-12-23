import Phaser from 'phaser';
import type { MazeSim, SimEvent } from '../../core/mazeSim';
import type { TheGaze } from '../../core/trials/theGaze';
import { SFX } from '../assets/manifest';
import type { Rect } from '../display';
import { bowFrame, gazeEdgeAlpha } from '../gazeTimeline';
import { saves } from '../storage/saveStore';
import { TRIAL_OVERLAY_DEPTH } from './trialArt';
import type { PlayEffect, TrialView } from './trialView';

/**
 * The Gaze on screen, in the maze: a red edge round the play area (`frame`) while the eyes are
 * open, that swells once when the hero is seen (gazeTimeline.ts says how strong), the hatchlings'
 * bow (drawn by actorView.ts from hunterPose), and the three sounds. The eyes themselves are in the
 * HUD (HudScene), or above a card's demo.
 */

const EDGE_KEY = 'gaze-edge';
const EDGE_RED = [200, 24, 32] as const;

export function createGazeView(scene: Phaser.Scene, gaze: TheGaze, frame: Rect, play: PlayEffect): TrialView {
  makeEdgeTexture(scene);
  const edge = scene.add
    .image(frame.x, frame.y, EDGE_KEY)
    .setOrigin(0)
    .setDisplaySize(frame.width, frame.height)
    .setDepth(TRIAL_OVERLAY_DEPTH)
    .setAlpha(0);
  // hatchlings_bow plays once per opening, as the first hatchling bows (they stop a step apart).
  let bowHeard = false;

  return {
    afterTick(_sim: MazeSim, events: readonly SimEvent[]): void {
      for (const event of events) {
        if (event.type === 'gazeWarning') play(SFX.gazeWarning);
        if (event.type === 'gazeSpotted') play(SFX.gazeSpotted);
        if (event.type === 'gazeOpen') bowHeard = false;
        if (event.type === 'huntersBowed' && !bowHeard) {
          play(SFX.hatchlingsBow);
          bowHeard = true;
        }
      }
    },

    update(sim: MazeSim): void {
      // Reduce flashes (Options → Accessibility) keeps the edge from swelling when the hero is seen.
      edge.setAlpha(gazeEdgeAlpha(gaze, sim.elapsedTicks, saves().settings.reduceFlashes));
    },

    hunterPose: (hunterId: string, sim: MazeSim) => bowFrame(gaze, hunterId, sim.elapsedTicks),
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
