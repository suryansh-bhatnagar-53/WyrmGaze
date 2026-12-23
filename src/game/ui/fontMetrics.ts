/**
 * A bitmap font's measurements, read from its BMFont XML (the format Phaser's BitmapText loads;
 * asset pack v1.8 brings the game's fonts in it). With them the tests can check that every line the
 * game shows fits its box, in the real font, without Phaser or a browser.
 *
 * Only what measuring needs: the line height, each character's advance, and kerning pairs. No
 * Phaser and no DOM parser (Node tests have none): BMFont XML is one tag per line, read with a
 * pattern.
 */

export interface FontMetrics {
  readonly lineHeight: number;
  /** How far the pen moves after each character, by character code. */
  readonly advance: ReadonlyMap<number, number>;
  /** Extra space between two characters ("first,second" codes), usually negative. */
  readonly kerning: ReadonlyMap<string, number>;
}

/** Reads a BMFont XML file's text. Throws, naming what is missing, if it isn't one. */
export function readFontMetrics(xml: string): FontMetrics {
  const common = /<common\b([^>]*)>/.exec(xml);
  if (!common) throw new Error('BMFont XML: no <common> tag');
  const lineHeight = Number(attribute(common[1] ?? '', 'lineHeight'));
  if (!Number.isFinite(lineHeight) || lineHeight <= 0) throw new Error('BMFont XML: <common> has no lineHeight');

  const advance = new Map<number, number>();
  for (const match of xml.matchAll(/<char\b([^>]*)>/g)) {
    const attrs = match[1] ?? '';
    advance.set(Number(attribute(attrs, 'id')), Number(attribute(attrs, 'xadvance')));
  }
  if (advance.size === 0) throw new Error('BMFont XML: no <char> tags');

  const kerning = new Map<string, number>();
  for (const match of xml.matchAll(/<kerning\b([^>]*)>/g)) {
    const attrs = match[1] ?? '';
    kerning.set(`${attribute(attrs, 'first')},${attribute(attrs, 'second')}`, Number(attribute(attrs, 'amount')));
  }
  return { lineHeight, advance, kerning };
}

/**
 * How wide a line is in pixels at the font's own size (scale 1): the advances plus kerning. Throws
 * for a character the font doesn't have, so a missing glyph is caught by the tests, not on screen.
 */
export function textWidth(font: FontMetrics, text: string): number {
  let width = 0;
  let previous: number | null = null;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    const step = font.advance.get(code);
    if (step === undefined) throw new Error(`the font has no "${char}" (U+${code.toString(16).toUpperCase().padStart(4, '0')})`);
    if (previous !== null) width += font.kerning.get(`${previous},${code}`) ?? 0;
    width += step;
    previous = code;
  }
  return width;
}

function attribute(attrs: string, name: string): string {
  const match = new RegExp(`\\b${name}="([^"]*)"`).exec(attrs);
  if (!match) throw new Error(`BMFont XML: a tag has no ${name}`);
  return match[1] ?? '';
}
