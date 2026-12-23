/**
 * The save (core/save.ts): read back what was written, and never fail on a broken or old save.
 */
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  SAVE_VERSION,
  completeChapter,
  hasProgress,
  markIntroSeen,
  newSave,
  readSave,
  resetProgress,
  startNewGame,
  withSettings,
  writeSave,
  type SaveData,
} from '../../src/core/save';

/** A save as the game makes it, part way through. */
function midGame(): SaveData {
  const save = withSettings(markIntroSeen(startNewGame(newSave())), { musicVolume: 0.5, reduceShake: true, bindings: { pause: ['P'] } });
  return save;
}

describe('the save: written and read back', () => {
  it('reads back exactly what was written', () => {
    const save = midGame();
    expect(readSave(writeSave(save))).toEqual({ save, problems: [] });
  });

  it('starts with no progress and the default settings when nothing is stored', () => {
    expect(readSave(null)).toEqual({ save: newSave(), problems: [] });
    expect(newSave()).toEqual({ version: SAVE_VERSION, chapterReached: 0, chaptersCompleted: [], introSeen: false, settings: DEFAULT_SETTINGS });
    expect(hasProgress(newSave())).toBe(false);
  });

  it('keeps the old mix at 100% on every slider, and the rest of the defaults as planned', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({
      masterVolume: 1,
      musicVolume: 1,
      effectsVolume: 1,
      ambienceVolume: 1,
      muted: false,
      brightness: 1,
      scaling: 'sharp',
      textSpeed: 'normal',
      reduceShake: false,
      reduceFlashes: false,
      soundCues: 'auto',
      bindings: {},
    });
  });
});

describe('the save: never fails on a bad one', () => {
  it.each([
    ['not JSON', '{oops', /not valid JSON/],
    ['not an object', '[1, 2]', /not an object/],
    ['another version', JSON.stringify({ ...newSave(), version: 2 }), /version 2, not 1/],
    ['no version', JSON.stringify({ chapterReached: 1 }), /version undefined/],
  ])('starts a new save when it is %s', (_label, text, problem) => {
    const { save, problems } = readSave(text);
    expect(save).toEqual(newSave());
    expect(problems.join(' ')).toMatch(problem);
  });

  it('gives a setting that is missing its default, quietly (a save from before that setting existed)', () => {
    const stored = { ...newSave(), settings: { musicVolume: 0.3 } };
    expect(readSave(JSON.stringify(stored))).toEqual({ save: { ...newSave(), settings: { ...DEFAULT_SETTINGS, musicVolume: 0.3 } }, problems: [] });
  });

  it('clamps numbers into range and replaces wrong values with defaults, saying which', () => {
    const stored = {
      ...newSave(),
      chapterReached: -1,
      introSeen: 'yes',
      settings: { masterVolume: 3, brightness: 0.1, scaling: 'blurry', muted: 1, effectsVolume: 'loud', bindings: { pause: [], skip: ['SPACE', 'X', 'Y'], confirm: ['ENTER'] } },
    };
    const { save, problems } = readSave(JSON.stringify(stored));
    expect(save.chapterReached).toBe(0);
    expect(save.introSeen).toBe(false);
    expect(save.settings).toMatchObject({ masterVolume: 1, brightness: 0.7, scaling: 'sharp', muted: false, effectsVolume: 1 });
    expect(save.settings.bindings).toEqual({ confirm: ['ENTER'] });
    expect(problems).toEqual([
      'chapterReached is not a whole number: using 0',
      'introSeen is not true or false: using false',
      'masterVolume 3 is outside 0–1: clamped',
      'effectsVolume is not a number: using 1',
      'muted is not true or false: using false',
      'brightness 0.1 is outside 0.7–1.3: clamped',
      `scaling "blurry" is not one of sharp, fill: using 'sharp'`,
      'bindings.pause is not 1–2 key names: using its default keys',
      'bindings.skip is not 1–2 key names: using its default keys',
    ]);
  });

  it('keeps completed chapters as a sorted list without repeats', () => {
    const { save } = readSave(JSON.stringify({ ...newSave(), chaptersCompleted: [2, 1, 1] }));
    expect(save.chaptersCompleted).toEqual([1, 2]);
    expect(readSave(JSON.stringify({ ...newSave(), chaptersCompleted: 'one' })).save.chaptersCompleted).toEqual([]);
  });
});

describe('progress through the chapters', () => {
  it('New Game starts Chapter 1 and keeps the settings', () => {
    const before = completeChapter(midGame(), 1);
    const after = startNewGame(before);
    expect(after).toMatchObject({ chapterReached: 1, chaptersCompleted: [], introSeen: false });
    expect(after.settings).toBe(before.settings);
    expect(hasProgress(after)).toBe(true);
  });

  it('finishing Chapter 1 completes it and reaches Chapter 2 (Continue: "Chapter 2 is coming")', () => {
    const done = completeChapter(midGame(), 1);
    expect(done).toMatchObject({ chapterReached: 2, chaptersCompleted: [1], introSeen: true });
    expect(completeChapter(done, 1)).toEqual(done);
  });

  it('Reset progress is a first visit again, but keeps the settings and key bindings', () => {
    const reset = resetProgress(completeChapter(midGame(), 1));
    expect(reset).toEqual(newSave(midGame().settings));
    expect(reset.settings.bindings).toEqual({ pause: ['P'] });
    expect(hasProgress(reset)).toBe(false);
  });

  it('never stores a setting out of range', () => {
    expect(withSettings(newSave(), { masterVolume: 1.5, brightness: 2 }).settings).toMatchObject({ masterVolume: 1, brightness: 1.3 });
  });
});
