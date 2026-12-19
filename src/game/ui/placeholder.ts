import Phaser from 'phaser';
import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../display';
import { addText } from './text';

export interface PlaceholderScreen {
  title: string;
  /** Lines of body text under the title. */
  lines?: readonly string[];
  /** Key hints along the bottom edge. */
  hint?: string;
}

/**
 * Draws a Milestone 0 placeholder screen: a title, some lines and a hint.
 * Each screen replaces this with its real layout in a later milestone.
 */
export function drawPlaceholder(scene: Phaser.Scene, screen: PlaceholderScreen): void {
  const centerX = GAME_WIDTH / 2;

  addText(scene, centerX, 36, screen.title, 'title', COLORS.crimsonText).setOrigin(0.5);

  (screen.lines ?? []).forEach((line, index) => {
    addText(scene, centerX, 72 + index * 14, line).setOrigin(0.5);
  });

  if (screen.hint) {
    addText(scene, centerX, GAME_HEIGHT - 12, screen.hint, 'small', COLORS.dimText).setOrigin(0.5);
  }
}

/** A see-through dark layer, so an overlay (Pause, Options) shows the screen under it. */
export function drawDimLayer(scene: Phaser.Scene, alpha = 0.85): void {
  scene.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x000000, alpha).setOrigin(0);
}
