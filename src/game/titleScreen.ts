/**
 * The title screen's rules, with no Phaser (unit-tested): reading title.json, which eye frame looks
 * at the mouse, the blink, and what the menu offers for a save. TitleScene only draws them.
 *
 * title.json (pack v1.5, ASSETS.md "Title screen") holds every number, in game pixels (480×270).
 */
import { hasProgress, type SaveData } from '../core/save';
import { CHAPTER } from '../core/runShape';

export type EyeSide = 'left' | 'right';

export interface TitleEye {
  readonly side: EyeSide;
  /** Where its frame's top-left corner goes. */
  readonly x: number;
  readonly y: number;
}

export interface EyeLook {
  /** The point the pupils look out from, and how far from it counts as "all the way". */
  readonly from: readonly [number, number];
  readonly range: readonly [number, number];
  /** Steps each side of the middle: the frames go from -stepsX to +stepsX (and -stepsY to +stepsY). */
  readonly stepsX: number;
  readonly stepsY: number;
}

export interface EyeBlink {
  /** Overlay names drawn over the look frame, in order (lid1, lid2, shut, lid2, lid1). */
  readonly sequence: readonly string[];
  readonly frameMs: number;
  /** A blink comes every min–max seconds, at random. */
  readonly everySeconds: readonly [number, number];
}

export interface TitleSpec {
  readonly video: { readonly displayScale: number; readonly file: string; readonly poster: string };
  readonly wordmark: { readonly file: string; readonly x: number; readonly y: number };
  readonly eyes: readonly TitleEye[];
  readonly look: EyeLook;
  readonly blink: EyeBlink;
}

/**
 * Where the menu and its hint go. In code, not read from title.json, because the menu is drawn the
 * moment the title opens, even before title.json has loaded (a test checks they agree): centred, the
 * first item under the snout, 13 px apart, the hint near the bottom.
 */
export const TITLE_MENU_LAYOUT = { centreX: 240, firstY: 205, spacing: 13, hintY: 260 } as const;

/** title.json, checked: throws, saying what is wrong, if a number or name the screen needs is missing. */
export function readTitleSpec(json: unknown): TitleSpec {
  const root = record(json, 'title.json');
  const video = record(root.video, 'video');
  const wordmark = record(root.wordmark, 'wordmark');
  const eyes = record(root.eyes, 'eyes');
  const look = record(eyes.look, 'eyes.look');
  const blink = record(eyes.blink, 'eyes.blink');
  if (!Array.isArray(eyes.eyes) || eyes.eyes.length === 0) throw new Error('title.json: "eyes.eyes" must be a list of eyes');
  const eyeList = eyes.eyes.map((item, i): TitleEye => {
    const eye = record(item, `eyes.eyes[${i}]`);
    if (eye.side !== 'left' && eye.side !== 'right') throw new Error(`title.json: "eyes.eyes[${i}].side" must be "left" or "right"`);
    return { side: eye.side, x: num(eye.x, `eyes.eyes[${i}].x`), y: num(eye.y, `eyes.eyes[${i}].y`) };
  });
  const sequence = strings(blink.sequence, 'eyes.blink.sequence');
  if (sequence.length === 0) throw new Error('title.json: "eyes.blink.sequence" is empty');
  const range = pair(look.range, 'eyes.look.range');
  const every = pair(blink.everySeconds, 'eyes.blink.everySeconds');
  if (every[0] <= 0 || every[1] < every[0]) throw new Error('title.json: "eyes.blink.everySeconds" must be [min, max] with 0 < min <= max');
  return {
    video: { displayScale: positive(video.displayScale, 'video.displayScale'), file: text(video.file, 'video.file'), poster: text(video.poster, 'video.poster') },
    wordmark: { file: text(wordmark.file, 'wordmark.file'), x: num(wordmark.x, 'wordmark.x'), y: num(wordmark.y, 'wordmark.y') },
    eyes: eyeList,
    look: {
      from: pair(look.from, 'eyes.look.from'),
      range: [positive(range[0], 'eyes.look.range[0]'), positive(range[1], 'eyes.look.range[1]')],
      stepsX: positive(look.stepsX, 'eyes.look.stepsX'),
      stepsY: positive(look.stepsY, 'eyes.look.stepsY'),
    },
    blink: { sequence, frameMs: positive(blink.frameMs, 'eyes.blink.frameMs'), everySeconds: every },
  };
}

/**
 * The look frame for one eye, `<side>_look_<ix>_<iy>`, following title.json's formula:
 * ix = round(clamp((x − 240) / 120, −1, 1) × 3), iy = round(clamp((y − 108) / 90, −1, 1)), signs always
 * written ("+0"). With no mouse yet (`cursor` null) the eyes look straight ahead: `_look_+0_+0`.
 * Halves round away from the middle, so the left and right of the screen mirror each other.
 */
export function eyeFrame(side: EyeSide, cursor: { readonly x: number; readonly y: number } | null, look: EyeLook): string {
  if (cursor === null) return `${side}_look_+0_+0`;
  const ix = step((cursor.x - look.from[0]) / look.range[0], look.stepsX);
  const iy = step((cursor.y - look.from[1]) / look.range[1], look.stepsY);
  return `${side}_look_${signed(ix)}_${signed(iy)}`;
}

function step(share: number, steps: number): number {
  const v = Math.min(1, Math.max(-1, share)) * steps;
  return Math.sign(v) * Math.round(Math.abs(v));
}

/** "+2", "-1", "+0" (never "-0"). */
function signed(n: number): string {
  return `${n < 0 ? '-' : '+'}${Math.abs(n)}`;
}

/** How long one blink lasts: 5 overlays × 70 ms = 350 ms. */
export function blinkLengthMs(blink: EyeBlink): number {
  return blink.sequence.length * blink.frameMs;
}

/** The overlay to draw over both eyes `ms` into a blink (`<side>_<name>`), or null once it is over. */
export function blinkOverlay(ms: number, blink: EyeBlink): string | null {
  if (ms < 0) return null;
  return blink.sequence[Math.floor(ms / blink.frameMs)] ?? null;
}

/** The wait before the next blink, from a random number in [0, 1): 4–9 s with title.json's numbers. */
export function nextBlinkDelayMs(random01: number, blink: EyeBlink): number {
  const [min, max] = blink.everySeconds;
  return (min + random01 * (max - min)) * 1000;
}

/**
 * What Continue does with this save: nothing (no save yet: greyed out), a new run of Chapter 1 down
 * the ladder (Milestone 5, D6: progress is saved per chapter, so there is nothing to resume inside
 * one), or, once Chapter 1 is finished, the line saying Chapter 2 is coming.
 */
export type ContinueChoice = 'none' | 'newRun' | 'comingSoon';

export function continueChoice(save: SaveData): ContinueChoice {
  if (!hasProgress(save)) return 'none';
  return save.chapterReached > CHAPTER ? 'comingSoon' : 'newRun';
}

/** New Game asks first when it would replace a save's progress. */
export function newGameAsksFirst(save: SaveData): boolean {
  return hasProgress(save);
}

function record(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error(`title.json: "${what}" must be an object`);
  return value as Record<string, unknown>;
}

function num(value: unknown, what: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`title.json: "${what}" must be a number`);
  return value;
}

function positive(value: unknown, what: string): number {
  const n = num(value, what);
  if (n <= 0) throw new Error(`title.json: "${what}" must be more than 0`);
  return n;
}

function text(value: unknown, what: string): string {
  if (typeof value !== 'string') throw new Error(`title.json: "${what}" must be a string`);
  return value;
}

function strings(value: unknown, what: string): string[] {
  if (!Array.isArray(value)) throw new Error(`title.json: "${what}" must be a list`);
  return value.map((item, i) => text(item, `${what}[${i}]`));
}

function pair(value: unknown, what: string): [number, number] {
  if (!Array.isArray(value) || value.length !== 2) throw new Error(`title.json: "${what}" must be a list of two numbers`);
  return [num(value[0], `${what}[0]`), num(value[1], `${what}[1]`)];
}
