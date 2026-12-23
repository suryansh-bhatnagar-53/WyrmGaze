import Phaser from 'phaser';
import { FONTS } from '../assets/manifest';
import { COLORS } from '../display';

/**
 * The game's bitmap fonts (asset pack v1.8; manifest.ts's FONTS, loaded by BootScene):
 * - `ui`: Wyrm 6, an original 6 px pixel font, for all game text (the default);
 * - `outline`: Wyrm 6 with a 1 px dark outline, for text drawn over the maze;
 * - `heading`: Cinzel Bold 16 px, for screen titles;
 * - `menu`: Cinzel Bold 12 px, for the title menu.
 *
 * Each draws at its own size (scale 1), so every glyph pixel is one game pixel. Text that must be
 * bigger is scaled by a whole number (Lava Rush's countdown), never by a fraction.
 */
export type TextFont = keyof typeof FONTS;

/** Adds a line (or lines, split on "\n") of text in one of the game's fonts, origin top left. */
export function addText(
  scene: Phaser.Scene,
  x: number,
  y: number,
  content: string,
  font: TextFont = 'ui',
  color: string = COLORS.text,
): Phaser.GameObjects.BitmapText {
  // No size given: the font's own, so the glyphs aren't stretched.
  return setTextColor(scene.add.bitmapText(x, y, FONTS[font].key, content), color);
}

/**
 * Colours a text. The glyphs are white, so the tint *is* the colour, and an outline stays dark under
 * it. Tinting needs WebGL: with the Canvas renderer (a fallback for old machines) text stays white.
 */
export function setTextColor(text: Phaser.GameObjects.BitmapText, color: string): Phaser.GameObjects.BitmapText {
  return text.setTint(hexToNumber(color));
}

/** '#ffd36e' -> 0xffd36e: the game keeps text colours as CSS strings, a tint takes a number. */
function hexToNumber(color: string): number {
  return Number.parseInt(color.replace('#', ''), 16);
}
