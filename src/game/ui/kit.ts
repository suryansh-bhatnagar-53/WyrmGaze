import Phaser from 'phaser';
import { ATLASES } from '../assets/manifest';
import { COLORS } from '../display';

/**
 * Pack v1.8's UI kit (ASSETS.md, "UI kit"): the stretchable panel and key cap, and the flickering
 * flame cursor. Used by the Options page.
 */

/** Nine-slice borders, in pixels: the panel's frame is 8 px, a key cap's 4 px. */
const BORDERS = { panel: 8, key_cap: 4 } as const;

/**
 * A stretched `panel` or `key_cap`, top-left at (x, y). Phaser's NineSlice needs WebGL; with the
 * Canvas renderer a plain dark box with an edge stands in.
 */
export function kitBox(
  scene: Phaser.Scene,
  frame: keyof typeof BORDERS,
  x: number,
  y: number,
  width: number,
  height: number,
): Phaser.GameObjects.NineSlice | Phaser.GameObjects.Rectangle {
  if (scene.game.renderer.type === Phaser.WEBGL) {
    const border = BORDERS[frame];
    return scene.add.nineslice(x, y, ATLASES.uiKit.key, frame, width, height, border, border, border, border).setOrigin(0);
  }
  return scene.add.rectangle(x, y, width, height, COLORS.panel).setOrigin(0).setStrokeStyle(1, COLORS.panelEdge);
}

/** The flame that marks the selected line: `cursor0` / `cursor1` at about 8 fps, its glow added on top. */
export interface FlameCursor {
  /** Puts the flame with its centre at (x, y). */
  moveTo(x: number, y: number): void;
  setVisible(visible: boolean): void;
}

const CURSOR_FRAME_MS = 125;

export function createFlameCursor(scene: Phaser.Scene, depth = 0): FlameCursor {
  const body = scene.add.image(0, 0, ATLASES.uiKit.key, 'cursor0').setDepth(depth);
  const glow = scene.add.image(0, 0, ATLASES.uiKitGlow.key, 'cursor0').setBlendMode(Phaser.BlendModes.ADD).setDepth(depth);
  const flicker = (): void => {
    const frame = Math.floor(scene.time.now / CURSOR_FRAME_MS) % 2 === 0 ? 'cursor0' : 'cursor1';
    if (body.frame.name !== frame) {
      body.setFrame(frame);
      glow.setFrame(frame);
    }
  };
  scene.events.on(Phaser.Scenes.Events.UPDATE, flicker);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.events.off(Phaser.Scenes.Events.UPDATE, flicker));
  return {
    moveTo: (x, y) => {
      // Whole pixels: the 7 × 7 flame's centre is half a pixel off a whole position.
      body.setPosition(Math.round(x), Math.round(y));
      glow.setPosition(Math.round(x), Math.round(y));
    },
    setVisible: (visible) => {
      body.setVisible(visible);
      glow.setVisible(visible);
    },
  };
}
