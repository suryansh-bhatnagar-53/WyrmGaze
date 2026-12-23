import Phaser from 'phaser';
import { FONTS } from '../assets/manifest';

/**
 * A stand-in for a font whose files failed to load.
 *
 * Phaser's BitmapText throws for a font key it doesn't know, so one missing font would stop the
 * game on its first screen. Instead BootScene registers this stand-in under the missing font's key:
 * plain glyphs drawn at run time with the browser's monospace font, in fixed cells (Phaser's
 * "RetroFont" format). It looks rough, but every screen stays readable, like the placeholder blocks
 * that stand in for maze art that fails to load.
 */

/** Printable ASCII, plus the other characters the game shows (the same set as Wyrm 6's). */
const CHARS =
  ' !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~' +
  '·–…×—’“”';
const CELL_WIDTH = 6;
const CELL_HEIGHT = 10;
const CELLS_PER_ROW = 16;

/** Registers a stand-in under every font key that has nothing in the cache. Returns the keys it filled. */
export function addMissingFonts(scene: Phaser.Scene): string[] {
  const missing = Object.values(FONTS)
    .map((font) => font.key)
    .filter((key) => !scene.cache.bitmapFont.exists(key));
  for (const key of missing) addFallbackFont(scene, key);
  return missing;
}

function addFallbackFont(scene: Phaser.Scene, key: string): void {
  const textureKey = `${key}-fallback`;
  const rows = Math.ceil(CHARS.length / CELLS_PER_ROW);
  const texture = scene.textures.exists(textureKey)
    ? null
    : scene.textures.createCanvas(textureKey, CELL_WIDTH * CELLS_PER_ROW, CELL_HEIGHT * rows);
  if (texture) {
    // White glyphs, so a tint colours them like the real fonts.
    const context = texture.getContext();
    context.fillStyle = '#ffffff';
    context.font = '9px monospace';
    context.textBaseline = 'top';
    [...CHARS].forEach((char, index) => {
      context.fillText(char, (index % CELLS_PER_ROW) * CELL_WIDTH, Math.floor(index / CELLS_PER_ROW) * CELL_HEIGHT);
    });
    texture.refresh();
  }
  const font = Phaser.GameObjects.RetroFont.Parse(scene, {
    image: textureKey,
    width: CELL_WIDTH,
    height: CELL_HEIGHT,
    chars: CHARS,
    charsPerRow: CELLS_PER_ROW,
    spacing: { x: 0, y: 0 },
    offset: { x: 0, y: 0 },
    lineSpacing: 0,
  });
  scene.cache.bitmapFont.add(key, font);
}
