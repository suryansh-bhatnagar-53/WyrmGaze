// The Options pages as data (src/game/optionsRows.ts): every setting has its row, the sliders land on
// whole steps, choices wrap, and every label, control, note, message and help line fits its place in
// the real font, whatever keys the player has chosen.
import { describe, expect, it } from 'vitest';
import { BRIGHTNESS_RANGE, DEFAULT_SETTINGS, SCALING_MODES, SOUND_CUE_MODES, TEXT_SPEEDS, type Settings } from '../../src/core/save';
import {
  BINDING_ROWS,
  DEFAULT_BINDINGS,
  assignKey,
  clearKey,
  keyLabel,
  type Bindings,
} from '../../src/game/input/bindings';
import {
  OPTION_ROWS,
  OPTION_SECTIONS,
  OPTIONS_BACK_LABEL,
  OPTIONS_CREDITS,
  OPTIONS_LAYOUT as L,
  OPTIONS_MESSAGES,
  RESET_QUESTION,
  SECTION_NOTES,
  TEXT_SPEED_SAMPLE,
  choiceChange,
  choiceLabel,
  nextChoice,
  optionsHelp,
  sliderFillPx,
  sliderLabel,
  sliderStep,
  sliderValueAt,
  type ChoiceRow,
  type OptionRow,
  type SliderRow,
} from '../../src/game/optionsRows';
import { MADE_BY_LINE } from '../../src/game/screenText';
import { widthIn } from './gameFonts';
import { bindableKeysByWidth } from './phaserKeys';

const ALL_ROWS: readonly OptionRow[] = Object.values(OPTION_ROWS).flat();
const sliders = ALL_ROWS.filter((row): row is SliderRow => row.kind === 'slider');
const choiceRows = ALL_ROWS.filter((row): row is ChoiceRow => row.kind === 'choice');
const VOLUME = { min: 0, max: 1, step: 0.1 };
const BRIGHTNESS = { min: BRIGHTNESS_RANGE[0], max: BRIGHTNESS_RANGE[1], step: 0.05 };

/** Presses Left or Right `times` times from `value`. */
function press(row: typeof VOLUME, value: number, direction: 1 | -1, times: number): number {
  let current = value;
  for (let i = 0; i < times; i++) current = sliderStep(row, current, direction);
  return current;
}

describe('the rows', () => {
  it('give every setting but the keys exactly one row (the keys have the Controls page)', () => {
    const settingRows = ALL_ROWS.flatMap((row) => ('setting' in row ? [row.setting] : []));
    const settings = (Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]).filter((key) => key !== 'bindings');
    expect([...settingRows].sort()).toEqual([...settings].sort());
  });

  it('have a page for every section; Credits is words only', () => {
    for (const section of OPTION_SECTIONS) expect(OPTION_ROWS[section.id], section.id).toBeDefined();
    expect(OPTION_ROWS.credits).toEqual([]);
    expect(OPTION_SECTIONS.map((section) => section.label)).toEqual(['Audio', 'Display', 'Gameplay', 'Accessibility', 'Controls', 'Data', 'Credits']);
  });

  it('put every key row on the Controls page, then Reset keys; Data has Reset progress', () => {
    const controls = OPTION_ROWS.controls;
    expect(controls.filter((row) => row.kind === 'keys').map((row) => row.label)).toEqual(BINDING_ROWS.map((row) => row.label));
    expect(controls.at(-1)).toMatchObject({ kind: 'button', action: 'resetKeys' });
    expect(OPTION_ROWS.data).toEqual([{ kind: 'button', label: 'Reset progress', action: 'resetProgress' }]);
  });

  it("offer each choice's own values, in the setting's order", () => {
    const values = (setting: ChoiceRow['setting']) => choiceRows.find((row) => row.setting === setting)?.options.map((option) => option.value);
    expect(values('scaling')).toEqual([...SCALING_MODES]);
    expect(values('textSpeed')).toEqual([...TEXT_SPEEDS]);
    expect(values('soundCues')).toEqual([...SOUND_CUE_MODES]);
  });

  it('give the sliders the save\'s ranges, each a whole number of steps', () => {
    for (const row of sliders) {
      const range = row.setting === 'brightness' ? BRIGHTNESS : VOLUME;
      expect({ min: row.min, max: row.max, step: row.step }, row.label).toEqual(range);
      const steps = (row.max - row.min) / row.step;
      expect(Math.abs(steps - Math.round(steps)), row.label).toBeLessThan(1e-9);
    }
  });
});

describe('a slider', () => {
  it('lands on exactly 1 after ten presses of 0.1, and on exactly 0 after ten back', () => {
    expect(press(VOLUME, 0, 1, 10)).toBe(1);
    expect(press(VOLUME, 1, -1, 10)).toBe(0);
    expect(press(VOLUME, 0, 1, 3)).toBe(0.3);
    expect(press(VOLUME, 0, 1, 7)).toBe(0.7);
  });

  it('stops at its ends', () => {
    expect(sliderStep(VOLUME, 1, 1)).toBe(1);
    expect(sliderStep(VOLUME, 0, -1)).toBe(0);
    expect(press(BRIGHTNESS, 1, 1, 50)).toBe(1.3);
    expect(press(BRIGHTNESS, 1, -1, 50)).toBe(0.7);
  });

  it('walks brightness from 70% to 130% in 12 steps of 5%, through exactly 100%', () => {
    expect(press(BRIGHTNESS, 0.7, 1, 6)).toBe(1);
    expect(press(BRIGHTNESS, 0.7, 1, 12)).toBe(1.3);
    expect(press(BRIGHTNESS, 1, -1, 1)).toBe(0.95);
  });

  it('snaps a value between steps (an old or hand-edited save) onto the step grid', () => {
    expect(sliderStep(VOLUME, 0.33, 1)).toBe(0.4);
    expect(sliderStep(VOLUME, 0.33, -1)).toBe(0.2);
  });

  it('takes a click as the nearest step along the track', () => {
    expect(sliderValueAt(VOLUME, 0)).toBe(0);
    expect(sliderValueAt(VOLUME, 1)).toBe(1);
    expect(sliderValueAt(VOLUME, 0.5)).toBe(0.5);
    expect(sliderValueAt(VOLUME, 0.04)).toBe(0);
    expect(sliderValueAt(VOLUME, 0.06)).toBe(0.1);
    expect(sliderValueAt(VOLUME, -0.2)).toBe(0);
    expect(sliderValueAt(VOLUME, 1.3)).toBe(1);
    expect(sliderValueAt(BRIGHTNESS, 0.5)).toBe(1);
  });

  it('fills the track in proportion, and shows the value as a percentage', () => {
    expect(sliderFillPx(VOLUME, 0, 64)).toBe(0);
    expect(sliderFillPx(VOLUME, 1, 64)).toBe(64);
    expect(sliderFillPx(VOLUME, 0.5, 64)).toBe(32);
    expect(sliderFillPx(BRIGHTNESS, 1, 64)).toBe(32);
    expect(sliderFillPx(BRIGHTNESS, 0.7, 64)).toBe(0);
    expect(sliderLabel(0.7)).toBe('70%');
    expect(sliderLabel(1)).toBe('100%');
    expect(sliderLabel(0)).toBe('0%');
    expect(sliderLabel(1.15)).toBe('115%');
  });
});

describe('a choice', () => {
  const speed = choiceRows.find((row) => row.setting === 'textSpeed');
  if (!speed) throw new Error('no text speed row');

  it('steps left and right, wrapping round the ends', () => {
    expect(nextChoice(speed, 'normal', 1)).toBe('slow');
    expect(nextChoice(speed, 'slow', 1)).toBe('instant');
    expect(nextChoice(speed, 'instant', -1)).toBe('slow');
    expect(nextChoice(speed, 'fast', -1)).toBe('instant');
  });

  it('shows the label of the value', () => {
    expect(choiceLabel(speed, 'normal')).toBe('Normal');
  });

  it('saves only a value of its own setting', () => {
    expect(choiceChange(speed, 'slow')).toEqual({ textSpeed: 'slow' });
    expect(choiceChange(speed, 'sharp')).toEqual({});
    for (const row of choiceRows) {
      for (const option of row.options) expect(choiceChange(row, option.value)).toEqual({ [row.setting]: option.value });
    }
  });
});

describe('the Credits page', () => {
  it('names the game, its maker and the studio first (Suryansh asked for the "Made by" line here too)', () => {
    expect(OPTIONS_CREDITS.slice(0, 3).map((line) => line.text)).toEqual(['WyrmGaze: Rise of the Slayer', MADE_BY_LINE, 'A student project by SURYABIT GAMES']);
    expect(MADE_BY_LINE).toBe('Made by Suryansh Bhatnagar');
  });
});

describe('every part of the page fits its place, in the real font', () => {
  /** The widest a centred line inside the panel may be (8 px borders). */
  const panelInner = L.panel.width - 16;
  const longKeys = bindableKeysByWidth();
  const longest = longKeys[0] ?? '';

  it('the section names, left of the divider', () => {
    for (const label of [...OPTION_SECTIONS.map((section) => section.label), OPTIONS_BACK_LABEL]) {
      expect(L.sectionX + widthIn('ui', label), label).toBeLessThanOrEqual(L.dividerX - 4);
    }
  });

  it("each row's label, before its control (a button's, to the page's edge)", () => {
    for (const row of ALL_ROWS) {
      const right = row.kind === 'button' ? L.contentRight : L.controlX - 8;
      expect(L.labelX + widthIn('ui', row.label), row.label).toBeLessThanOrEqual(right);
    }
    expect(L.labelX + widthIn('ui', RESET_QUESTION)).toBeLessThanOrEqual(L.contentRight);
  });

  it('the controls: a slider and its widest percentage, a toggle, a choice between its arrows', () => {
    expect(L.controlX + L.sliderWidth + L.sliderLabelGap + widthIn('ui', '130%')).toBeLessThanOrEqual(L.contentRight);
    expect(L.controlX + 19 + widthIn('ui', 'Off')).toBeLessThanOrEqual(L.contentRight);
    expect(L.controlX + L.choiceWidth + 5).toBeLessThanOrEqual(L.contentRight);
    for (const row of choiceRows) {
      for (const option of row.options) expect(widthIn('ui', option.label), option.label).toBeLessThanOrEqual(L.choiceWidth - 12);
    }
  });

  it('both key caps of a row, with the longest key name a player can bind', () => {
    const capWidth = Math.max(12, Math.ceil(widthIn('ui', keyLabel(longest))) + 8);
    expect(capWidth, keyLabel(longest)).toBeLessThanOrEqual(L.secondKeyX - 2);
    expect(L.controlX + L.secondKeyX + capWidth).toBeLessThanOrEqual(L.contentRight);
  });

  it('the notes, the text speed sample and the credits', () => {
    for (const line of [...Object.values(SECTION_NOTES).flat(), TEXT_SPEED_SAMPLE]) {
      expect(L.labelX + widthIn('ui', line), line).toBeLessThanOrEqual(L.contentRight);
    }
    for (const line of OPTIONS_CREDITS) {
      if (line.text !== '') expect(widthIn('ui', line.text), line.text).toBeLessThanOrEqual(L.contentRight - L.labelX);
    }
  });

  it('every page stays above the help line', () => {
    const rowY = (index: number) => L.firstRowY + index * L.rowPitch;
    for (const section of OPTION_SECTIONS) {
      const rows = OPTION_ROWS[section.id].length;
      const notes = SECTION_NOTES[section.id]?.length ?? 0;
      const notesY = rowY(rows) + 4;
      let lastY = Math.max(rowY(rows - 1), notes > 0 ? notesY + (notes - 1) * L.textPitch : 0);
      if (section.id === 'gameplay') lastY = notesY + notes * L.textPitch + 6;
      if (section.id === 'credits') lastY = L.firstRowY + (OPTIONS_CREDITS.length - 1) * L.textPitch;
      expect(lastY + 6, section.id).toBeLessThanOrEqual(L.helpY - 6);
    }
    expect(rowY(OPTION_SECTIONS.length) + 6).toBeLessThanOrEqual(L.helpY - 6); // Back
  });

  it('the help line, with the defaults and with the longest keys on the moves', () => {
    const [a = longest, b = longest] = longKeys;
    const longMoves: Bindings = { ...DEFAULT_BINDINGS, moveUp: [a], moveDown: [b], moveLeft: [a], moveRight: [b] };
    type HelpState = [focus: 'sections' | 'rows', row: OptionRow | undefined, waiting: 'key' | 'confirmReset' | null];
    const states: HelpState[] = [
      ['sections', undefined, null],
      ['rows', undefined, 'confirmReset'],
      ...ALL_ROWS.flatMap((row): HelpState[] => [
        ['rows', row, null],
        ['rows', row, 'key'],
      ]),
    ];
    for (const bindings of [DEFAULT_BINDINGS, longMoves]) {
      for (const [focus, row, waiting] of states) {
        const help = optionsHelp(focus, row, waiting, bindings);
        expect(widthIn('ui', help), help).toBeLessThanOrEqual(panelInner);
      }
    }
  });

  it("every message: Options' own, and every one a key change can give, with any key", () => {
    const messages = new Set<string>(Object.values(OPTIONS_MESSAGES));
    // Start from the defaults, and from every row holding long-named keys (for "... now uses Page Down").
    let longBindings = DEFAULT_BINDINGS;
    BINDING_ROWS.forEach((row, index) => {
      longBindings = assignKey(longBindings, row.id, 1, longKeys[index] ?? longest).bindings;
    });
    for (const bindings of [DEFAULT_BINDINGS, longBindings]) {
      for (const row of BINDING_ROWS) {
        for (const slot of [0, 1]) {
          const cleared = clearKey(bindings, row.id, slot).message;
          if (cleared) messages.add(cleared);
          for (const key of [...longKeys, 'F5', 'PRINT_SCREEN', 'CAPS_LOCK', 'ENTER', 'ESC']) {
            const message = assignKey(bindings, row.id, slot, key).message;
            if (message) messages.add(message);
          }
        }
      }
    }
    expect(messages.size).toBeGreaterThan(20);
    for (const message of messages) expect(widthIn('ui', message), message).toBeLessThanOrEqual(panelInner);
  });
});
