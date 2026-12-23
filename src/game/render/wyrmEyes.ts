import Phaser from 'phaser';
import type { GazePhase } from '../../core/trials/theGaze';
import { ATLASES } from '../assets/manifest';
import { gazeEyeFrame } from '../gazeTimeline';

/**
 * The Wyrm's eyes, looking towards the hero: in the HUD (HudScene) at 2× (84 × 16), and over The
 * Gaze's demo on its card (CardDemoScene) at 1×, so they fit its top wall row. Five frames, from
 * looking far left to far right (`look-2` … `look+2`); in The Gaze also `shut`, `half` and
 * `wide-2` … `wide+2` (gazeEyeFrame() picks them). Their glowing pixels (hud/wyrm_eyes_emissive,
 * the same frames) are added on top, as the actors' are (phase 6).
 */
const EYE_LOOKS = ['-2', '-1', '+0', '+1', '+2'] as const;
const HUD_EYE_SCALE = 2;

export interface WyrmEyes {
  /**
   * Looks towards `heroX` (in tiles, of a maze `mazeWidth` tiles wide). `gaze` is The Gaze's phase
   * (shut, half open for the warning, or wide open), or null when the eyes only look.
   */
  show(heroX: number, mazeWidth: number, gaze: GazePhase | null): void;
}

export function createWyrmEyes(scene: Phaser.Scene, x: number, y: number, scale = HUD_EYE_SCALE): WyrmEyes {
  const eyes = scene.add.image(x, y, ATLASES.wyrmEyes.key, 'look+0').setScale(scale);
  const glow = scene.add
    .image(x, y, ATLASES.wyrmEyesGlow.key, 'look+0')
    .setScale(scale)
    .setBlendMode(Phaser.BlendModes.ADD);

  return {
    show(heroX: number, mazeWidth: number, gaze: GazePhase | null): void {
      const look = eyeLookTowards(heroX, mazeWidth);
      const frame = gaze === null ? `look${look}` : gazeEyeFrame(gaze, look);
      if (eyes.frame.name === frame) return;
      eyes.setFrame(frame);
      glow.setFrame(frame);
    },
  };
}

/** Which way the eyes look ('-2' … '+2'): by which fifth of the maze's width the hero is in. */
function eyeLookTowards(heroX: number, mazeWidth: number): string {
  const share = (heroX + 0.5) / mazeWidth;
  const index = Math.min(EYE_LOOKS.length - 1, Math.max(0, Math.floor(share * EYE_LOOKS.length)));
  return EYE_LOOKS[index] ?? '+0';
}
