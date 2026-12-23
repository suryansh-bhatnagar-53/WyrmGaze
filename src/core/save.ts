/**
 * The save (CLAUDE.md section 7, SaveData): progress, saved per chapter, and the player's settings.
 * Plain data and pure functions; game/storage/ keeps it between visits (localStorage in the browser,
 * an in-memory copy when the browser refuses), so it stays testable and an Android build can store it
 * its own way later (architecture rule 8).
 *
 * Reading never fails: a missing, broken or unknown save gives a fresh one, and a setting that is
 * missing or out of range gets its default (each problem is reported, for the dev console).
 */

/** Bump when the shape changes in a way old saves can't be read as. */
export const SAVE_VERSION = 1;

export const SCALING_MODES = ['sharp', 'fill'] as const;
export type ScalingMode = (typeof SCALING_MODES)[number];
export const TEXT_SPEEDS = ['instant', 'fast', 'normal', 'slow'] as const;
export type TextSpeed = (typeof TEXT_SPEEDS)[number];
export const SOUND_CUE_MODES = ['off', 'on', 'auto'] as const;
export type SoundCueMode = (typeof SOUND_CUE_MODES)[number];

/** Brightness is a factor on the picture: 0.7 (darker) to 1.3 (brighter). */
export const BRIGHTNESS_RANGE: readonly [number, number] = [0.7, 1.3];
/** Up to two keys per action, like the defaults (an arrow key and a letter). */
export const KEYS_PER_ACTION = 2;

export interface Settings {
  /** 0–1. Every sound: Phaser's global volume. */
  readonly masterVolume: number;
  /** 0–1, each a share of its channel's level in the mix (game/audio/mix.ts). */
  readonly musicVolume: number;
  readonly effectsVolume: number;
  readonly ambienceVolume: number;
  readonly muted: boolean;
  /** Asked for again at "Press any key" (a browser only allows full screen after a key or a click). */
  readonly fullScreen: boolean;
  readonly brightness: number;
  /** 'sharp': whole pixels only; 'fill': the largest fit, pixels a little uneven. */
  readonly scaling: ScalingMode;
  /** How fast the Wyrm's lines type out. */
  readonly textSpeed: TextSpeed;
  readonly reduceShake: boolean;
  readonly reduceFlashes: boolean;
  /** Lights Out's visual sound cues: 'auto' shows them whenever the sound is off. */
  readonly soundCues: SoundCueMode;
  /**
   * Rebound actions only, by action name (game/input/bindings.ts): Phaser key names, at most two. An
   * action not listed keeps its default keys. The game checks the names; this only checks the shape.
   */
  readonly bindings: Readonly<Record<string, readonly string[]>>;
}

export interface SaveData {
  readonly version: number;
  /** 0 until the first New Game ("no save"), 1 while in Chapter 1, 2 once Chapter 1 is finished. */
  readonly chapterReached: number;
  readonly chaptersCompleted: readonly number[];
  readonly introSeen: boolean;
  readonly settings: Settings;
}

/** 100% on every slider keeps the mix as it was before settings existed (CLAUDE.md section 10). */
export const DEFAULT_SETTINGS: Settings = {
  masterVolume: 1,
  musicVolume: 1,
  effectsVolume: 1,
  ambienceVolume: 1,
  muted: false,
  fullScreen: false,
  brightness: 1,
  scaling: 'sharp',
  textSpeed: 'normal',
  reduceShake: false,
  reduceFlashes: false,
  soundCues: 'auto',
  bindings: {},
};

/** A save with no progress yet: what a first visit starts with. */
export function newSave(settings: Settings = DEFAULT_SETTINGS): SaveData {
  return { version: SAVE_VERSION, chapterReached: 0, chaptersCompleted: [], introSeen: false, settings };
}

/** The save as text, for storage. */
export function writeSave(save: SaveData): string {
  return JSON.stringify(save);
}

/** A stored save (or null for none), checked. Unreadable parts become defaults, with a note why. */
export function readSave(text: string | null): { readonly save: SaveData; readonly problems: string[] } {
  if (text === null) return { save: newSave(), problems: [] };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { save: newSave(), problems: ['the save is not valid JSON: starting a new one'] };
  }
  if (!isRecord(json)) return { save: newSave(), problems: ['the save is not an object: starting a new one'] };
  if (json['version'] !== SAVE_VERSION) {
    return { save: newSave(), problems: [`the save is version ${String(json['version'])}, not ${SAVE_VERSION}: starting a new one`] };
  }

  const problems: string[] = [];
  const chapterReached = wholeNumber(json['chapterReached'], 0, 'chapterReached', problems);
  const completed = json['chaptersCompleted'];
  let chaptersCompleted: number[] = [];
  if (Array.isArray(completed) && completed.every((n) => Number.isInteger(n) && n >= 1)) {
    chaptersCompleted = [...new Set(completed as number[])].sort((a, b) => a - b);
  } else {
    problems.push('chaptersCompleted is not a list of chapter numbers: none kept');
  }
  const introSeen = bool(json['introSeen'], false, 'introSeen', problems);
  const settings = readSettings(json['settings'], problems);
  return { save: { version: SAVE_VERSION, chapterReached, chaptersCompleted, introSeen, settings }, problems };
}

/** True once the player has started a game: Continue is offered, and New Game asks first. */
export function hasProgress(save: SaveData): boolean {
  return save.chapterReached > 0;
}

/** New Game: progress starts again at Chapter 1; the settings stay. */
export function startNewGame(save: SaveData): SaveData {
  return { ...save, chapterReached: 1, chaptersCompleted: [], introSeen: false };
}

/** The intro has played (to its end, or skipped). */
export function markIntroSeen(save: SaveData): SaveData {
  return { ...save, introSeen: true };
}

/** A chapter is finished: it is completed, and the next one is reached. */
export function completeChapter(save: SaveData, chapter: number): SaveData {
  const chaptersCompleted = [...new Set([...save.chaptersCompleted, chapter])].sort((a, b) => a - b);
  return { ...save, chaptersCompleted, chapterReached: Math.max(save.chapterReached, chapter + 1) };
}

/** Options → Data → Reset progress: as a first visit, but the settings (and key bindings) stay. */
export function resetProgress(save: SaveData): SaveData {
  return newSave(save.settings);
}

/** The save with some settings changed (each still checked, so nothing out of range is ever stored). */
export function withSettings(save: SaveData, changes: Partial<Settings>): SaveData {
  const problems: string[] = [];
  return { ...save, settings: readSettings({ ...save.settings, ...changes }, problems) };
}

function readSettings(value: unknown, problems: string[]): Settings {
  if (value === undefined) return DEFAULT_SETTINGS;
  if (!isRecord(value)) {
    problems.push('settings is not an object: using the defaults');
    return DEFAULT_SETTINGS;
  }
  const d = DEFAULT_SETTINGS;
  return {
    masterVolume: unit(value['masterVolume'], d.masterVolume, 'masterVolume', problems),
    musicVolume: unit(value['musicVolume'], d.musicVolume, 'musicVolume', problems),
    effectsVolume: unit(value['effectsVolume'], d.effectsVolume, 'effectsVolume', problems),
    ambienceVolume: unit(value['ambienceVolume'], d.ambienceVolume, 'ambienceVolume', problems),
    muted: bool(value['muted'], d.muted, 'muted', problems),
    fullScreen: bool(value['fullScreen'], d.fullScreen, 'fullScreen', problems),
    brightness: inRange(value['brightness'], d.brightness, BRIGHTNESS_RANGE, 'brightness', problems),
    scaling: oneOf(value['scaling'], SCALING_MODES, d.scaling, 'scaling', problems),
    textSpeed: oneOf(value['textSpeed'], TEXT_SPEEDS, d.textSpeed, 'textSpeed', problems),
    reduceShake: bool(value['reduceShake'], d.reduceShake, 'reduceShake', problems),
    reduceFlashes: bool(value['reduceFlashes'], d.reduceFlashes, 'reduceFlashes', problems),
    soundCues: oneOf(value['soundCues'], SOUND_CUE_MODES, d.soundCues, 'soundCues', problems),
    bindings: readBindings(value['bindings'], problems),
  };
}

function readBindings(value: unknown, problems: string[]): Readonly<Record<string, readonly string[]>> {
  if (value === undefined) return {};
  if (!isRecord(value)) {
    problems.push('bindings is not an object: using the default keys');
    return {};
  }
  const bindings: Record<string, readonly string[]> = {};
  for (const [action, keys] of Object.entries(value)) {
    const ok = Array.isArray(keys) && keys.length >= 1 && keys.length <= KEYS_PER_ACTION && keys.every((key) => typeof key === 'string' && key !== '');
    if (ok) bindings[action] = [...(keys as string[])];
    else problems.push(`bindings.${action} is not 1–${KEYS_PER_ACTION} key names: using its default keys`);
  }
  return bindings;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A setting that isn't there yet (a save from before it existed) quietly takes its default. */
function bool(value: unknown, fallback: boolean, name: string, problems: string[]): boolean {
  if (value === undefined) return fallback;
  if (typeof value === 'boolean') return value;
  problems.push(`${name} is not true or false: using ${String(fallback)}`);
  return fallback;
}

function unit(value: unknown, fallback: number, name: string, problems: string[]): number {
  return inRange(value, fallback, [0, 1], name, problems);
}

/** A number, clamped into its range (out of range is noted); anything else takes the default. */
function inRange(value: unknown, fallback: number, [low, high]: readonly [number, number], name: string, problems: string[]): number {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    problems.push(`${name} is not a number: using ${fallback}`);
    return fallback;
  }
  if (value < low || value > high) problems.push(`${name} ${value} is outside ${low}–${high}: clamped`);
  return Math.min(high, Math.max(low, value));
}

function wholeNumber(value: unknown, fallback: number, name: string, problems: string[]): number {
  if (value === undefined) return fallback;
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) return value;
  problems.push(`${name} is not a whole number: using ${fallback}`);
  return fallback;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T, name: string, problems: string[]): T {
  if (value === undefined) return fallback;
  const found = allowed.find((option) => option === value);
  if (found !== undefined) return found;
  problems.push(`${name} ${JSON.stringify(value)} is not one of ${allowed.join(', ')}: using '${fallback}'`);
  return fallback;
}
