/**
 * The game's real fonts (pack v1.8, manifest.ts's FONTS), measured from their BMFont XML, for tests
 * that check a line fits its place on screen. Shared helpers, not a test.
 */
import { readPublicBytes } from '../../scripts/publicFiles.js';
import { FONTS } from '../../src/game/assets/manifest';
import { readFontMetrics, textWidth, type FontMetrics } from '../../src/game/ui/fontMetrics';

export type FontName = keyof typeof FONTS;

const metrics = new Map<FontName, FontMetrics>();

/** A font's measurements, read once. */
export function fontMetrics(font: FontName): FontMetrics {
  let found = metrics.get(font);
  if (!found) {
    found = readFontMetrics(new TextDecoder().decode(readPublicBytes(FONTS[font].data)));
    metrics.set(font, found);
  }
  return found;
}

/** How wide `text` is in game pixels, drawn in `font` at its own size (throws for a missing glyph). */
export function widthIn(font: FontName, text: string): number {
  return textWidth(fontMetrics(font), text);
}

/** A full-width line: 444 px leaves 18 px each side of the 480 px screen. */
export const SCREEN_LINE_MAX_PX = 444;
