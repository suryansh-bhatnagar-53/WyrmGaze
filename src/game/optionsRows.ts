/**
 * The Options pages as data (Milestone 5, phase 4): the sections down the left, the rows of each, and
 * the rules for changing a value (slider steps, choices, labels). OptionsScene draws them and turns
 * key presses and clicks into these changes; the settings themselves are core/save.ts's.
 *
 * No Phaser here, so it is unit-tested (tests/game/optionsRows.test.ts).
 */
import {
  BRIGHTNESS_RANGE,
  SCALING_MODES,
  SOUND_CUE_MODES,
  TEXT_SPEEDS,
  type ScalingMode,
  type Settings,
  type SoundCueMode,
  type TextSpeed,
} from '../core/save';
import { BINDING_ROWS, keyHint, menuMoveHint, type BindingRow, type Bindings } from './input/bindings';
import { CREDITS_HEADING, CREDITS_LINES, GAME_NAME_LINE, MADE_BY_LINE, MADE_WITH_LINE, STUDIO_LINE } from './screenText';
import { TEXT_SPEED_LABELS } from './typewriter';

export type SectionId = 'audio' | 'display' | 'gameplay' | 'accessibility' | 'controls' | 'data' | 'credits';

/** The last entry of the left column, under the sections: closes Options. */
export const OPTIONS_BACK_LABEL = 'Back';

/** The left column, top to bottom (Back follows them). */
export const OPTION_SECTIONS: readonly { readonly id: SectionId; readonly label: string }[] = [
  { id: 'audio', label: 'Audio' },
  { id: 'display', label: 'Display' },
  { id: 'gameplay', label: 'Gameplay' },
  { id: 'accessibility', label: 'Accessibility' },
  { id: 'controls', label: 'Controls' },
  { id: 'data', label: 'Data' },
  { id: 'credits', label: 'Credits' },
];

type NumberSetting = 'masterVolume' | 'musicVolume' | 'effectsVolume' | 'ambienceVolume' | 'brightness';
type BooleanSetting = 'muted' | 'fullScreen' | 'reduceShake' | 'reduceFlashes';
type ChoiceSetting = 'scaling' | 'textSpeed' | 'soundCues';

export interface SliderRow {
  readonly kind: 'slider';
  readonly label: string;
  readonly setting: NumberSetting;
  readonly min: number;
  readonly max: number;
  /** One press of Left or Right. */
  readonly step: number;
}

export interface ToggleRow {
  readonly kind: 'toggle';
  readonly label: string;
  readonly setting: BooleanSetting;
}

export interface ChoiceRow {
  readonly kind: 'choice';
  readonly label: string;
  readonly setting: ChoiceSetting;
  readonly options: readonly { readonly value: string; readonly label: string }[];
}

/** A key row of the Controls page: two slots, each a key or empty. */
export interface KeysRow {
  readonly kind: 'keys';
  readonly label: string;
  readonly binding: BindingRow;
}

export interface ButtonRow {
  readonly kind: 'button';
  readonly label: string;
  readonly action: 'resetKeys' | 'resetProgress';
}

export type OptionRow = SliderRow | ToggleRow | ChoiceRow | KeysRow | ButtonRow;

const VOLUME = { min: 0, max: 1, step: 0.1 } as const;

const choices = <T extends string>(values: readonly T[], label: (value: T) => string): ChoiceRow['options'] =>
  values.map((value) => ({ value, label: label(value) }));

const SCALING_LABELS: Readonly<Record<ScalingMode, string>> = { sharp: 'Sharp', fill: 'Fill' };
const SOUND_CUE_LABELS: Readonly<Record<SoundCueMode, string>> = { off: 'Off', on: 'On', auto: 'Auto' };

/** Each section's rows, top to bottom. Credits has none: it is text (screenText.ts). */
export const OPTION_ROWS: Readonly<Record<SectionId, readonly OptionRow[]>> = {
  audio: [
    { kind: 'slider', label: 'Master volume', setting: 'masterVolume', ...VOLUME },
    { kind: 'slider', label: 'Music', setting: 'musicVolume', ...VOLUME },
    { kind: 'slider', label: 'Effects', setting: 'effectsVolume', ...VOLUME },
    { kind: 'slider', label: 'Ambience', setting: 'ambienceVolume', ...VOLUME },
    { kind: 'toggle', label: 'Mute', setting: 'muted' },
  ],
  display: [
    { kind: 'toggle', label: 'Full screen', setting: 'fullScreen' },
    { kind: 'slider', label: 'Brightness', setting: 'brightness', min: BRIGHTNESS_RANGE[0], max: BRIGHTNESS_RANGE[1], step: 0.05 },
    { kind: 'choice', label: 'Scaling', setting: 'scaling', options: choices(SCALING_MODES, (mode) => SCALING_LABELS[mode]) },
  ],
  gameplay: [
    { kind: 'choice', label: 'Text speed', setting: 'textSpeed', options: choices<TextSpeed>(TEXT_SPEEDS, (speed) => TEXT_SPEED_LABELS[speed]) },
  ],
  accessibility: [
    { kind: 'toggle', label: 'Reduce screen shake', setting: 'reduceShake' },
    { kind: 'toggle', label: 'Reduce flashes', setting: 'reduceFlashes' },
    { kind: 'choice', label: 'Visual sound cues', setting: 'soundCues', options: choices(SOUND_CUE_MODES, (mode) => SOUND_CUE_LABELS[mode]) },
  ],
  controls: [
    ...BINDING_ROWS.map((binding): KeysRow => ({ kind: 'keys', label: binding.label, binding })),
    { kind: 'button', label: 'Reset keys to defaults', action: 'resetKeys' },
  ],
  data: [{ kind: 'button', label: 'Reset progress', action: 'resetProgress' }],
  credits: [],
};

/** Lines under some sections' rows, saying what they do (dim text). */
export const SECTION_NOTES: Readonly<Partial<Record<SectionId, readonly string[]>>> = {
  gameplay: ["How fast the Wyrm's words appear.", 'Enter shows them at once. Try it:'],
  accessibility: ['Sound cues: marks at the edge of the torch light', 'in Lights Out. Auto: on whenever the sound is off.'],
  data: ['Starts Chapter 1 again. Your settings and keys stay.'],
};

/** The Gameplay page types this at the chosen speed, each time the speed changes (one of the Wyrm's own lines). */
export const TEXT_SPEED_SAMPLE = '"Not one step wasted. Then I shall send more."';

/** The Credits page, top to bottom ('' is a gap): the Thanks screen's credits, in the page's column. */
export const OPTIONS_CREDITS: readonly { readonly text: string; readonly tone: 'title' | 'body' | 'dim' }[] = [
  { text: GAME_NAME_LINE, tone: 'title' },
  { text: MADE_BY_LINE, tone: 'body' },
  { text: STUDIO_LINE, tone: 'body' },
  { text: '', tone: 'body' },
  { text: CREDITS_HEADING, tone: 'dim' },
  ...CREDITS_LINES.map((text) => ({ text, tone: 'body' as const })),
  { text: '', tone: 'body' },
  { text: MADE_WITH_LINE, tone: 'dim' },
];

/** Reset progress asks first, in its row's place (crimson). */
export const RESET_QUESTION = 'Reset progress? Enter or click: yes   Esc: no';

/** What Options says in the help line's place for a moment (a key change's own words: input/bindings.ts). */
export const OPTIONS_MESSAGES = {
  noFullScreen: "This browser can't go full screen here",
  keyUnusable: "That key can't be used",
  keysReset: 'Every key is back to its default',
  resetDuringRun: 'Reset progress from the title screen, not during a run',
  nothingToReset: 'There is no progress to reset',
  progressReset: 'Progress reset. Your settings and keys stay.',
} as const;

/**
 * The help line at the bottom: the keys that work right now, named as the player has them.
 * `waiting` is a key slot waiting for its key, or Reset progress waiting for yes or no.
 */
export function optionsHelp(
  focus: 'sections' | 'rows',
  row: OptionRow | undefined,
  waiting: 'key' | 'confirmReset' | null,
  bindings: Bindings,
): string {
  const leftRight = `${keyHint(bindings, 'moveLeft')}/${keyHint(bindings, 'moveRight')}`;
  if (waiting === 'key') return `Press a key for ${row?.label ?? ''}   Backspace: clear   Esc: cancel`;
  if (waiting === 'confirmReset') return 'Enter: reset progress   Esc: keep it';
  if (focus === 'sections') return `${menuMoveHint(bindings)}: choose   Enter: open   Esc: close`;
  switch (row?.kind) {
    case 'slider':
    case 'choice':
      return `${leftRight}: change   Esc: back`;
    case 'toggle':
      return 'Enter: switch   Esc: back';
    case 'keys':
      return `Enter: change key   ${leftRight}: other key   Esc: back`;
    default:
      return 'Enter: do it   Esc: back';
  }
}

/**
 * Where everything goes, in game pixels (the screen is 480 × 270). The tests check every label and
 * control fits its place in the real font.
 */
export const OPTIONS_LAYOUT = {
  /** The kit's nine-slice panel behind the page. */
  panel: { x: 12, y: 6, width: 456, height: 258 },
  titleY: 22,
  /** Sections: left edge of their names; the flame cursor goes 10 px left of a selected name. */
  sectionX: 36,
  /** Rows (and sections) start here, one every rowPitch pixels (the middle of each line). */
  firstRowY: 52,
  rowPitch: 16,
  /** A thin line between the sections and the rows. */
  dividerX: 118,
  /** A row's label starts here; its control (slider, toggle, choice, keys) at controlX. */
  labelX: 134,
  controlX: 300,
  /** Nothing on a row goes past this. */
  contentRight: 456,
  /** The help or message line at the bottom. */
  helpY: 246,
  /** The pitch of the notes and credits lines (Wyrm 6's line is 9 px). */
  textPitch: 11,
  /** The slider's track (the kit's slider_track) and the gap before its percentage. */
  sliderWidth: 64,
  sliderLabelGap: 8,
  /** A choice: the label centred between the arrows, this far apart (left edges). */
  choiceWidth: 80,
  /** The second key cap's left edge, from controlX. */
  secondKeyX: 64,
} as const;

/**
 * A slider's value one step left (−1) or right (+1), kept to whole steps and inside its range. Rounded
 * to the step, so ten presses of 0.1 land on exactly 1, not 0.9999999.
 */
export function sliderStep(row: Pick<SliderRow, 'min' | 'max' | 'step'>, value: number, direction: 1 | -1): number {
  const steps = Math.round((value - row.min) / row.step) + direction;
  const next = row.min + steps * row.step;
  return roundTo(Math.min(row.max, Math.max(row.min, next)), row.step);
}

/** The value under a click at `fraction` (0 = the track's left end, 1 = its right end), to the nearest step. */
export function sliderValueAt(row: Pick<SliderRow, 'min' | 'max' | 'step'>, fraction: number): number {
  const clamped = Math.min(1, Math.max(0, fraction));
  const steps = Math.round((clamped * (row.max - row.min)) / row.step);
  return roundTo(row.min + steps * row.step, row.step);
}

/** How many of the track's `width` pixels the fill covers at `value`. */
export function sliderFillPx(row: Pick<SliderRow, 'min' | 'max'>, value: number, width: number): number {
  const fraction = (value - row.min) / (row.max - row.min);
  return Math.round(Math.min(1, Math.max(0, fraction)) * width);
}

/** A slider's value as the page shows it: a percentage ("70%", "100%"). */
export function sliderLabel(value: number): string {
  return `${Math.round(value * 100)}%`;
}

/** The next option left (−1) or right (+1), wrapping round the ends. */
export function nextChoice(row: Pick<ChoiceRow, 'options'>, current: string, direction: 1 | -1): string {
  const count = row.options.length;
  const index = Math.max(0, row.options.findIndex((option) => option.value === current));
  return row.options[(index + direction + count) % count]?.value ?? current;
}

/** The label of a choice row's current value. */
export function choiceLabel(row: Pick<ChoiceRow, 'options'>, current: string): string {
  return row.options.find((option) => option.value === current)?.label ?? current;
}

/**
 * The change to the settings for a choice row's new value, or no change if the value isn't one of the
 * setting's own (checked against the setting's list, so a wrong value can never be saved).
 */
export function choiceChange(row: ChoiceRow, value: string): Partial<Settings> {
  switch (row.setting) {
    case 'scaling':
      return isOneOf(SCALING_MODES, value) ? { scaling: value } : {};
    case 'textSpeed':
      return isOneOf(TEXT_SPEEDS, value) ? { textSpeed: value } : {};
    case 'soundCues':
      return isOneOf(SOUND_CUE_MODES, value) ? { soundCues: value } : {};
  }
}

function isOneOf<T extends string>(values: readonly T[], value: string): value is T {
  return (values as readonly string[]).includes(value);
}

function roundTo(value: number, step: number): number {
  const decimals = Math.max(0, Math.ceil(-Math.log10(step)));
  return Number(value.toFixed(decimals));
}
