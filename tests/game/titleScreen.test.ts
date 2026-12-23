// The title screen's rules (game/titleScreen.ts) with the pack's own title.json and eye frames.
import { describe, expect, it } from 'vitest';
import { readPublicJson } from '../../scripts/publicFiles.js';
import { completeChapter, newSave, resetProgress, startNewGame, withSettings } from '../../src/core/save';
import { TITLE_EYES, TITLE_IMAGES, TITLE_SPEC, TITLE_VIDEO_FILE } from '../../src/game/assets/manifest';
import {
  TITLE_MENU_LAYOUT,
  blinkLengthMs,
  blinkOverlay,
  continueChoice,
  eyeFrame,
  newGameAsksFirst,
  nextBlinkDelayMs,
  readTitleSpec,
  type EyeSide,
} from '../../src/game/titleScreen';

// The game's 480 × 270 screen (display.ts imports Phaser, so it can't be imported in a Node test).
const GAME_WIDTH = 480;
const GAME_HEIGHT = 270;

const json = readPublicJson(TITLE_SPEC.file) as { video: { w: number; h: number }; menu: unknown; eyes: object };
const spec = readTitleSpec(json);
const eyeFrames = Object.keys((readPublicJson(TITLE_EYES.frames) as { frames: Record<string, unknown> }).frames);

describe('title.json', () => {
  it('places the two eyes and names the files the manifest loads', () => {
    expect(spec.eyes).toEqual([
      { side: 'left', x: 181, y: 99 },
      { side: 'right', x: 267, y: 99 },
    ]);
    expect(TITLE_VIDEO_FILE).toBe(`assets/title/${spec.video.file}`);
    expect(TITLE_IMAGES.poster.file).toBe(`assets/title/${spec.video.poster}`);
    expect(TITLE_IMAGES.wordmark.file).toBe(`assets/title/${spec.wordmark.file}`);
  });

  it("agrees with the menu's place in code (drawn before title.json has loaded)", () => {
    expect(json.menu).toMatchObject(TITLE_MENU_LAYOUT);
  });

  it('scales the video to exactly the screen (TitleScene sizes it to 480 × 270)', () => {
    expect(json.video.w * spec.video.displayScale).toBe(GAME_WIDTH);
    expect(json.video.h * spec.video.displayScale).toBe(GAME_HEIGHT);
  });

  it('is refused with a clear message when broken', () => {
    expect(() => readTitleSpec(null)).toThrow('"title.json" must be an object');
    expect(() => readTitleSpec({ ...json, eyes: { ...json.eyes, eyes: [] } })).toThrow('"eyes.eyes" must be a list');
    const blinkless = JSON.parse(JSON.stringify(json)) as { eyes: { blink: { everySeconds: number[] } } };
    blinkless.eyes.blink.everySeconds = [9, 4];
    expect(() => readTitleSpec(blinkless)).toThrow('min <= max');
  });
});

describe('the eyes follow the mouse', () => {
  const frame = (x: number, y: number, side: EyeSide = 'left'): string => eyeFrame(side, { x, y }, spec.look);

  it('look straight ahead with no mouse yet, and from the middle (240, 108)', () => {
    expect(eyeFrame('left', null, spec.look)).toBe('left_look_+0_+0');
    expect(eyeFrame('right', null, spec.look)).toBe('right_look_+0_+0');
    expect(frame(240, 108)).toBe('left_look_+0_+0');
  });

  it('look all the way into each corner, and no further off the screen', () => {
    expect(frame(0, 0)).toBe('left_look_-3_-1');
    expect(frame(479, 0)).toBe('left_look_+3_-1');
    expect(frame(0, 269)).toBe('left_look_-3_+1');
    expect(frame(479, 269, 'right')).toBe('right_look_+3_+1');
    expect(frame(-500, 900)).toBe('left_look_-3_+1');
  });

  it('move one step per 40 px across, mirrored left and right (halves round away from the middle)', () => {
    expect([200, 220, 230, 250, 260, 280, 320, 360].map((x) => frame(x, 108))).toEqual([
      'left_look_-1_+0',
      'left_look_-1_+0',
      'left_look_+0_+0',
      'left_look_+0_+0',
      'left_look_+1_+0',
      'left_look_+1_+0',
      'left_look_+2_+0',
      'left_look_+3_+0',
    ]);
  });

  it('only ever ask for frames the atlas has (every pixel of the screen, both eyes, and the blink)', () => {
    const asked = new Set<string>();
    for (const side of ['left', 'right'] as const) {
      asked.add(eyeFrame(side, null, spec.look));
      for (let y = -20; y <= GAME_HEIGHT + 20; y += 2) for (let x = -20; x <= GAME_WIDTH + 20; x += 2) asked.add(eyeFrame(side, { x, y }, spec.look));
      for (const overlay of spec.blink.sequence) asked.add(`${side}_${overlay}`);
    }
    expect(asked.size).toBe(2 * (21 + 3));
    for (const name of asked) expect(eyeFrames, name).toContain(name);
  });
});

describe('the eyes blink', () => {
  it('lid1, lid2, shut, lid2, lid1, 70 ms each, then nothing', () => {
    const at = (ms: number): string | null => blinkOverlay(ms, spec.blink);
    expect([-1, 0, 69, 70, 140, 210, 280, 349, 350].map(at)).toEqual([null, 'lid1', 'lid1', 'lid2', 'shut', 'lid2', 'lid1', 'lid1', null]);
    expect(blinkLengthMs(spec.blink)).toBe(350);
  });

  it('every 4–9 s', () => {
    expect(nextBlinkDelayMs(0, spec.blink)).toBe(4000);
    expect(nextBlinkDelayMs(0.5, spec.blink)).toBe(6500);
    expect(nextBlinkDelayMs(0.9999, spec.blink)).toBeLessThan(9000);
  });
});

describe('the title menu and the save', () => {
  const fresh = newSave();
  const inChapter1 = startNewGame(fresh);
  const finished = completeChapter(inChapter1, 1);

  it('Continue: greyed out with no save, a new run in Chapter 1, "Chapter 2 is coming" once it is finished', () => {
    expect(continueChoice(fresh)).toBe('none');
    expect(continueChoice(inChapter1)).toBe('newRun');
    expect(continueChoice(finished)).toBe('comingSoon');
    expect(continueChoice(resetProgress(finished))).toBe('none');
  });

  it('New Game asks first only when there is progress to replace (settings alone are not progress)', () => {
    expect(newGameAsksFirst(fresh)).toBe(false);
    expect(newGameAsksFirst(withSettings(fresh, { muted: true }))).toBe(false);
    expect(newGameAsksFirst(inChapter1)).toBe(true);
    expect(newGameAsksFirst(finished)).toBe(true);
  });
});
