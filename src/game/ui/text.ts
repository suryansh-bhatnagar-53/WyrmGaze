import Phaser from 'phaser';
import { COLORS } from '../display';

/**
 * Text sizes in native pixels (the screen is only 480×270).
 * Placeholder font until a pixel bitmap font arrives in Milestone 5.
 */
const FONT_SIZES = {
  small: 8,
  body: 10,
  title: 20,
} as const;

export type TextSize = keyof typeof FONT_SIZES;

/** Adds a line of text with the game's placeholder font. */
export function addText(
  scene: Phaser.Scene,
  x: number,
  y: number,
  content: string,
  size: TextSize = 'body',
  color: string = COLORS.text,
): Phaser.GameObjects.Text {
  return scene.add.text(x, y, content, {
    fontFamily: 'monospace',
    fontSize: `${FONT_SIZES[size]}px`,
    color,
  });
}
