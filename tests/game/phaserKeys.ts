// Every key name Phaser knows, read from its own KeyCodes list (the tests can't import Phaser: it
// needs a browser window). The width tests use them to find the longest key names a player could
// bind, so a hint or key cap that names a key fits whatever key it is. Not a test.
import { readProjectText } from '../../scripts/publicFiles.js';
import { canBind, keyLabel } from '../../src/game/input/bindings';
import { widthIn, type FontName } from './gameFonts';

const KEY_CODES_FILE = 'node_modules/phaser/src/input/keyboard/keys/KeyCodes.js';

/** Phaser's key names ('BACKSPACE', 'PAGE_DOWN', 'A', …), in the file's order. */
export const PHASER_KEY_NAMES: readonly string[] = [...readProjectText(KEY_CODES_FILE).matchAll(/^\s+([A-Z][A-Z0-9_]*):\s*\d+,?\s*$/gm)].map(
  (match) => match[1] ?? '',
);

/** The keys the Controls page takes, widest label first in `font`. */
export function bindableKeysByWidth(font: FontName = 'ui'): string[] {
  return PHASER_KEY_NAMES.filter(canBind).sort((a, b) => widthIn(font, keyLabel(b)) - widthIn(font, keyLabel(a)));
}
