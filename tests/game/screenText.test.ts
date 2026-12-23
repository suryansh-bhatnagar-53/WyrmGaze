// The boot, title and Thanks screens' fixed words (game/screenText.ts): the approved disclaimer word
// for word, and every line fits where it is drawn, in its own font (widthIn throws for a glyph the
// font lacks).
import { describe, expect, it } from 'vitest';
import {
  CHAPTER_2_COMING,
  CREDITS_HEADING,
  CREDITS_LINES,
  DISCLAIMER_LINE_MAX_PX,
  DISCLAIMER_PARAGRAPHS,
  DISCLAIMER_TITLE,
  DISCLAIMER_WARNING_PARAGRAPH,
  MADE_BY_LINE,
  MADE_WITH_LINE,
  NEW_GAME_ANSWERS,
  NEW_GAME_QUESTION,
  THANKS_CLOSE_LINE,
  THANKS_LINES,
  THANKS_TITLE,
  TITLE_HINT,
  TITLE_MENU_LABELS,
  titleHint,
} from '../../src/game/screenText';
import { DEFAULT_BINDINGS, keyLabel, menuMoveHint } from '../../src/game/input/bindings';
import { SCREEN_LINE_MAX_PX, widthIn } from './gameFonts';
import { bindableKeysByWidth } from './phaserKeys';

/** Suryansh's final text (2026-12-23), one string per paragraph, exactly as approved. */
const APPROVED_DISCLAIMER = [
  'WyrmGaze: Rise of the Slayer is a work of fiction. All characters, names, ages, kingdoms, places, creatures and events in it are invented. Any resemblance to real persons, living or dead, or to real places or events is purely coincidental. No dragons were harmed in the making of this game.',
  'Photosensitivity: this game contains flashing lights and screen shake. You can soften both in Options > Accessibility.',
  'Best played with headphones.',
  'A student project by SURYABIT GAMES.',
];

describe('the disclaimer', () => {
  it('is the approved text, word for word, under its title', () => {
    expect(DISCLAIMER_TITLE).toBe('DISCLAIMER');
    expect(DISCLAIMER_PARAGRAPHS.map((lines) => lines.join(' '))).toEqual(APPROVED_DISCLAIMER);
    expect(DISCLAIMER_PARAGRAPHS[DISCLAIMER_WARNING_PARAGRAPH]?.[0]).toMatch(/^Photosensitivity:/);
  });

  it('fits: every line within 380 px in Wyrm 6, the title on the screen in the heading font', () => {
    for (const line of DISCLAIMER_PARAGRAPHS.flat()) expect(widthIn('ui', line), line).toBeLessThanOrEqual(DISCLAIMER_LINE_MAX_PX);
    expect(widthIn('heading', DISCLAIMER_TITLE)).toBeLessThanOrEqual(SCREEN_LINE_MAX_PX);
  });
});

describe('the title screen', () => {
  it("the menu's items fit between the Wyrm's horns, with the selection marks, in the menu font", () => {
    // The menu sits under the snout (title.json: centred at x 240); 160 px keeps it inside the dark
    // area the art keeps clear.
    for (const label of [...Object.values(TITLE_MENU_LABELS), ...Object.values(NEW_GAME_ANSWERS)]) {
      expect(widthIn('menu', `> ${label} <`), label).toBeLessThanOrEqual(160);
    }
  });

  it('the hint, the New Game question and the Chapter 2 line fit the screen in the outlined font (over the video)', () => {
    for (const line of [TITLE_HINT, CHAPTER_2_COMING, ...NEW_GAME_QUESTION]) {
      expect(widthIn('outline', line), line).toBeLessThanOrEqual(SCREEN_LINE_MAX_PX);
    }
  });

  it('the hint names the move keys in use: "Arrows/WASD" with the defaults, the two keys otherwise, and fits with the longest', () => {
    expect(titleHint(menuMoveHint(DEFAULT_BINDINGS))).toBe(TITLE_HINT);
    const [a = 'UP', b = 'DOWN'] = bindableKeysByWidth('outline');
    const rebound = { ...DEFAULT_BINDINGS, moveUp: [a], moveDown: [b] };
    const hint = titleHint(menuMoveHint(rebound));
    expect(hint).toBe(`${keyLabel(a)}/${keyLabel(b)} + Enter, or click`);
    expect(widthIn('outline', hint), hint).toBeLessThanOrEqual(SCREEN_LINE_MAX_PX);
  });
});

describe('the Thanks screen', () => {
  it("names the game's maker, in Suryansh's words, under the game's name", () => {
    expect(MADE_BY_LINE).toBe('Made by Suryansh Bhatnagar');
    expect(THANKS_LINES).toEqual(['WyrmGaze: Rise of the Slayer', 'Made by Suryansh Bhatnagar', 'A student project by SURYABIT GAMES']);
  });

  it('names the fonts and their licence, as their licences and the pack ask', () => {
    const credits = CREDITS_LINES.join(' ');
    expect(credits).toContain('Cinzel');
    expect(credits).toContain('The Cinzel Project Authors');
    expect(credits).toContain('New Rocker');
    for (const author of ['Pablo Impallari', 'Brenda Gallo', 'Rodrigo Fuenzalida']) expect(credits).toContain(author);
    expect(credits).toContain('SIL Open Font License 1.1');
  });

  it('fits the screen: the title in the heading font, the rest in Wyrm 6', () => {
    expect(widthIn('heading', THANKS_TITLE)).toBeLessThanOrEqual(SCREEN_LINE_MAX_PX);
    for (const line of [...THANKS_LINES, CREDITS_HEADING, ...CREDITS_LINES, MADE_WITH_LINE, THANKS_CLOSE_LINE]) {
      expect(widthIn('ui', line), line).toBeLessThanOrEqual(SCREEN_LINE_MAX_PX);
    }
  });
});
