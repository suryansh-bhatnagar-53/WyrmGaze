// The comfort settings' rules (src/game/comfort.ts): Reduce flashes' soft wash (D9) and when Lights
// Out shows its visual sound cues (D11). The coin, the red edge and the beam have their own tests in
// their timelines' test files.
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../src/core/save';
import {
  REDUCED_FLASH_ALPHA,
  REDUCED_FLASH_MS,
  effectsAudible,
  reducedFlashAlpha,
  soundCuesOn,
} from '../../src/game/comfort';

describe('a reduced flash (Reduce flashes on)', () => {
  it('starts as a 30% wash and fades to nothing over 0.5 s', () => {
    expect(REDUCED_FLASH_ALPHA).toBe(0.3);
    expect(REDUCED_FLASH_MS).toBe(500);
    expect(reducedFlashAlpha(0)).toBe(0.3);
    expect(reducedFlashAlpha(250)).toBeCloseTo(0.15);
    expect(reducedFlashAlpha(500)).toBe(0);
    expect(reducedFlashAlpha(-1)).toBe(0);
    expect(reducedFlashAlpha(2000)).toBe(0);
  });

  it('only ever fades: never brighter than it was a moment before', () => {
    for (let ms = 1; ms <= 600; ms++) expect(reducedFlashAlpha(ms)).toBeLessThanOrEqual(reducedFlashAlpha(ms - 1));
  });
});

describe('can the player hear the effects?', () => {
  it('yes with the defaults', () => {
    expect(effectsAudible(DEFAULT_SETTINGS)).toBe(true);
  });

  it('no when muted, or with the master or the effects slider at 0', () => {
    expect(effectsAudible({ ...DEFAULT_SETTINGS, muted: true })).toBe(false);
    expect(effectsAudible({ ...DEFAULT_SETTINGS, masterVolume: 0 })).toBe(false);
    expect(effectsAudible({ ...DEFAULT_SETTINGS, effectsVolume: 0 })).toBe(false);
  });

  it('yes with the music or the ambience at 0 (the steps are effects)', () => {
    const quietBackground = { ...DEFAULT_SETTINGS, musicVolume: 0, ambienceVolume: 0, effectsVolume: 0.1 };
    expect(effectsAudible(quietBackground)).toBe(true);
  });
});

describe("Lights Out's visual sound cues (D11)", () => {
  it('Off: never; On: always', () => {
    expect(soundCuesOn('off', true)).toBe(false);
    expect(soundCuesOn('off', false)).toBe(false);
    expect(soundCuesOn('on', true)).toBe(true);
    expect(soundCuesOn('on', false)).toBe(true);
  });

  it('Auto (the default): only while the effects can\'t be heard', () => {
    expect(DEFAULT_SETTINGS.soundCues).toBe('auto');
    expect(soundCuesOn('auto', true)).toBe(false);
    expect(soundCuesOn('auto', false)).toBe(true);
    expect(soundCuesOn('auto', effectsAudible({ ...DEFAULT_SETTINGS, muted: true }))).toBe(true);
  });
});
