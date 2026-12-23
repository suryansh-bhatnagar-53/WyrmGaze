import type Phaser from 'phaser';
import type { GazePhase } from '../../core/trials/theGaze';
import { ATLASES } from '../assets/manifest';
import { gazeEyeFrame } from '../gazeTimeline';

/**
 * The Wyrm's eyes, looking towards the hero: in the HUD (HudScene) at 2× (84 × 16), and over The
 * Gaze's demo on its card (CardDemoScene) at 1×, so they fit its top wall row. Five frames, from
 * looking far left to far right.
 */
const EYE_LOOKS = ['-2', '-1', '+0', '+1', '+2'] as const;
const HUD_EYE_SCALE = 2;

/**
 * The Gaze, until asset pack v1.6 adds the eyes' `shut`, `half` and `wide±n` frames: the usual
 * frame squashed to a slit when shut, half open for the warning, and bigger and red when open.
 */
const PLACEHOLDER_EYES = {
  shut: { scaleY: 0.25, scaleX: 1, tint: 0x8a6a6a },
  half: { scaleY: 0.6, scaleX: 1, tint: 0xffffff },
  wide: { scaleY: 1.25, scaleX: 1.1, tint: 0xff5a5a },
} as const;

export interface WyrmEyes {
  /**
   * Looks towards `heroX` (in tiles, of a maze `mazeWidth` tiles wide). `gaze` is The Gaze's phase
   * (shut, half open for the warning, or wide open), or null when the eyes only look.
   */
  show(heroX: number, mazeWidth: number, gaze: GazePhase | null): void;
}

export function createWyrmEyes(scene: Phaser.Scene, x: number, y: number, scale = HUD_EYE_SCALE): WyrmEyes {
  const eyes = scene.add.image(x, y, ATLASES.wyrmEyes.key, 'look+0').setScale(scale);
  const showFrame = (frame: string): void => {
    if (eyes.frame.name !== frame) eyes.setFrame(frame);
  };

  return {
    show(heroX: number, mazeWidth: number, gaze: GazePhase | null): void {
      const look = eyeLookTowards(heroX, mazeWidth);
      if (gaze === null) {
        showFrame(`look${look}`);
        return;
      }
      // The eyes atlas's own frames once asset pack v1.6 has them; until then, the placeholders.
      const frame = gazeEyeFrame(gaze, look);
      if (scene.textures.get(ATLASES.wyrmEyes.key).has(frame)) {
        showFrame(frame);
        return;
      }
      const stand = gaze === 'open' ? PLACEHOLDER_EYES.wide : gaze === 'warning' ? PLACEHOLDER_EYES.half : PLACEHOLDER_EYES.shut;
      showFrame(`look${look}`);
      eyes.setScale(scale * stand.scaleX, scale * stand.scaleY).setTint(stand.tint);
    },
  };
}

/** Which way the eyes look ('-2' … '+2'): by which fifth of the maze's width the hero is in. */
function eyeLookTowards(heroX: number, mazeWidth: number): string {
  const share = (heroX + 0.5) / mazeWidth;
  const index = Math.min(EYE_LOOKS.length - 1, Math.max(0, Math.floor(share * EYE_LOOKS.length)));
  return EYE_LOOKS[index] ?? '+0';
}
