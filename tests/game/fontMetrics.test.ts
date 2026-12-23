/**
 * The bitmap-font measurer (game/ui/fontMetrics.ts) on a tiny BMFont XML written here, in the
 * format Phaser's BitmapText loads. When asset pack v1.8's fonts arrive, the width checks on every
 * screen's lines use it with the real files.
 */
import { describe, expect, it } from 'vitest';
import { publicFileExists } from '../../scripts/publicFiles.js';
import { readFontMetrics, textWidth } from '../../src/game/ui/fontMetrics';

const SAMPLE = `<?xml version="1.0"?>
<font>
  <info face="Sample" size="8" bold="0" italic="0" charset="" unicode="1" stretchH="100" smooth="0" aa="1" padding="0,0,0,0" spacing="1,1"/>
  <common lineHeight="9" base="7" scaleW="64" scaleH="32" pages="1" packed="0"/>
  <pages>
    <page id="0" file="sample.png"/>
  </pages>
  <chars count="4">
    <char id="32" x="0" y="0" width="0" height="0" xoffset="0" yoffset="0" xadvance="3" page="0" chnl="15"/>
    <char id="65" x="1" y="0" width="5" height="7" xoffset="0" yoffset="0" xadvance="6" page="0" chnl="15"/>
    <char id="86" x="7" y="0" width="5" height="7" xoffset="0" yoffset="0" xadvance="6" page="0" chnl="15"/>
    <char id="183" x="13" y="0" width="1" height="1" xoffset="1" yoffset="3" xadvance="3" page="0" chnl="15"/>
  </chars>
  <kernings count="1">
    <kerning first="65" second="86" amount="-1"/>
  </kernings>
</font>`;

describe('bitmap font metrics', () => {
  const font = readFontMetrics(SAMPLE);

  it('reads the line height, the advances and the kerning', () => {
    expect(font.lineHeight).toBe(9);
    expect([...font.advance.entries()]).toEqual([
      [32, 3],
      [65, 6],
      [86, 6],
      [183, 3],
    ]);
    expect(font.kerning.get('65,86')).toBe(-1);
  });

  it('measures a line: the advances, plus kerning between pairs', () => {
    expect(textWidth(font, '')).toBe(0);
    expect(textWidth(font, 'A A')).toBe(15);
    expect(textWidth(font, 'AV')).toBe(11);
    expect(textWidth(font, 'VA')).toBe(12);
    expect(textWidth(font, 'A·V')).toBe(15);
  });

  it('refuses a character the font lacks, naming it', () => {
    expect(() => textWidth(font, 'AB')).toThrow('the font has no "B" (U+0042)');
    expect(() => textWidth(font, '…')).toThrow('(U+2026)');
  });

  it('refuses a file that is not BMFont XML', () => {
    expect(() => readFontMetrics('info face=x size=8\ncommon lineHeight=9')).toThrow('no <common> tag');
    expect(() => readFontMetrics('<common base="7"/>')).toThrow('no lineHeight');
    expect(() => readFontMetrics('<common lineHeight="9"/>')).toThrow('no <char> tags');
  });
});

describe('asset pack v1.8 fonts', () => {
  // A reminder: fails on purpose once the pack's fonts are in, to say the font swap (Milestone 5,
  // phase 2) can be finished: load them in Boot, switch ui/text.ts to BitmapText, check every
  // screen's line widths with readFontMetrics().
  it('are not in yet (until then the game draws its text in the stand-in monospace)', () => {
    expect(publicFileExists('assets/fonts/ui.xml'), 'pack v1.8 fonts have arrived: finish phase 2').toBe(false);
  });
});
