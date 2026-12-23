/**
 * The bitmap-font measurer (game/ui/fontMetrics.ts), first on a tiny BMFont XML written here, in
 * the format Phaser's BitmapText loads; then on the game's real fonts (pack v1.8): every character
 * the game shows is there, and lines fit where the game draws them. (The Verdict screen's and the
 * cards' lines: verdictText.test.ts and cardText.test.ts.)
 */
import { describe, expect, it } from 'vitest';
import type { FinalTrialMode } from '../../src/core/runShape';
import type { Judgement } from '../../src/core/scoring';
import { DEMO_ART_WIDTH, FONTS } from '../../src/game/assets/manifest';
import { allMazes } from '../../src/game/content';
import { HUD_COLUMNS, hudMuteLabel } from '../../src/game/hudLayout';
import { keyLabel } from '../../src/game/input/bindings';
import { REPORT_COLUMNS, REPORT_HEADER } from '../../src/game/runReport';
import { readFontMetrics, textWidth } from '../../src/game/ui/fontMetrics';
import { coinLine, judgementLine } from '../../src/game/verdictText';
import { SCREEN_LINE_MAX_PX, fontMetrics, widthIn, type FontName } from './gameFonts';
import { bindableKeysByWidth } from './phaserKeys';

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

describe("the game's fonts (pack v1.8, ASSETS.md \"Fonts\")", () => {
  /** Printable ASCII, and the other characters the game shows (· in "Next: … · 3 hunters", … in "Loading…"). */
  const GAME_CHARACTERS = [...Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)), '·', '–', '…', '×'];

  it('have every character the game shows, in all four fonts', () => {
    for (const font of Object.keys(FONTS) as FontName[]) {
      const missing = GAME_CHARACTERS.filter((char) => !fontMetrics(font).advance.has(char.codePointAt(0) ?? 0));
      expect(missing, font).toEqual([]);
    }
  });

  it("are Wyrm 6 as described: a 9 px line (11 outlined), the same advances outlined, every digit as wide", () => {
    expect(fontMetrics('ui').lineHeight).toBe(9);
    expect(fontMetrics('outline').lineHeight).toBe(11);
    expect([...fontMetrics('outline').advance]).toEqual([...fontMetrics('ui').advance]);
    // So timers and step counts don't jiggle as their digits change.
    expect(new Set([...'0123456789'].map((digit) => widthIn('ui', digit))).size).toBe(1);
  });
});

describe('every line fits its place, in the real font', () => {
  const caveNames = allMazes().map((maze) => maze.name);

  it("the HUD's labels fit their slots (hudLayout.ts), at the largest numbers they can show", () => {
    const { maze, counts, time } = HUD_COLUMNS;
    for (const label of ['MAZE 6/6', ...caveNames]) expect(widthIn('ui', label), label).toBeLessThanOrEqual(maze.width);
    for (const label of ['HUNTERS 12', 'STEPS 9999']) expect(widthIn('ui', label), label).toBeLessThanOrEqual(counts.width);
    // HudScene's timer, Lava Rush's study line at its longest, and the mute states.
    for (const label of ['TIME 9:59', 'LAVA!', 'MOVE WHEN READY 0:15', 'M: SOUND ON', 'M: MUTED']) {
      expect(widthIn('ui', label), label).toBeLessThanOrEqual(time.width);
    }
  });

  it('the mute state fits under the timer whatever key mutes (Options → Controls)', () => {
    for (const key of bindableKeysByWidth().slice(0, 5)) {
      for (const muted of [false, true]) {
        const label = hudMuteLabel(keyLabel(key), muted);
        expect(widthIn('ui', label), label).toBeLessThanOrEqual(HUD_COLUMNS.time.width);
      }
    }
    expect(hudMuteLabel('M', false)).toBe('M: SOUND ON');
    expect(hudMuteLabel('Page Down', true)).toBe('PAGE DOWN: MUTED');
  });

  it("the card demo's study line fits the demo's box (its maze art's width), in the outlined font", () => {
    expect(widthIn('outline', 'MOVE WHEN READY 0:15')).toBeLessThanOrEqual(DEMO_ART_WIDTH - 8);
  });

  it("the end-screen table's cells fit their columns (runReport.ts), whatever the cave or count", () => {
    const widest = [['6'], caveNames, ['9999'], ['999'], ['999'], ['+3', '-1', '(trial)', 'CAUGHT', 'BURNED']];
    REPORT_COLUMNS.forEach((column, index) => {
      for (const cell of [REPORT_HEADER[index] ?? '', ...(widest[index] ?? [])]) {
        expect(widthIn('ui', cell), `column ${index}: ${cell}`).toBeLessThanOrEqual(column.width);
      }
    });
  });

  it('the Judgement and coin toss lines fit the screen', () => {
    const judgements: readonly Judgement[] = ['impressed', 'bored', 'coinToss'];
    const coins: readonly FinalTrialMode[] = ['challenge', 'lavaRush'];
    for (const line of [...judgements.map(judgementLine), ...coins.map(coinLine)]) {
      expect(widthIn('ui', line), line).toBeLessThanOrEqual(SCREEN_LINE_MAX_PX);
    }
  });
});
