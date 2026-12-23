// The comfort settings' rules (src/game/comfort.ts): Reduce flashes' soft wash (D9) and when Lights
// Out shows its visual sound cues (D11). The coin, the red edge and the beam have their own tests in
// their timelines' test files.
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../src/core/save';
import {
  REDUCED_FLASH_ALPHA,
  REDUCED_FLASH_MS,
  effectsAudible,
  flashAlpha,
  reducedFlash,
  soundCuesOn,
  type FlashLook,
} from '../../src/game/comfort';
import { INTRO_CUES } from '../../src/game/assets/manifest';
import { readIntroCues } from '../../src/game/introTimeline';
import { readPublicJson } from '../../scripts/publicFiles.js';

describe('a flash', () => {
  it('fading (decay): from its strength to nothing over its duration', () => {
    const flash: FlashLook = { strength: 0.45, durationMs: 180, decay: true };
    expect(flashAlpha(flash, 0)).toBe(0.45);
    expect(flashAlpha(flash, 90)).toBeCloseTo(0.225);
    expect(flashAlpha(flash, 180)).toBe(0);
    expect(flashAlpha(flash, -1)).toBe(0);
  });

  it('holding: its strength for its whole duration, then nothing', () => {
    const flash: FlashLook = { strength: 0.07, durationMs: 50, decay: false };
    expect(flashAlpha(flash, 0)).toBe(0.07);
    expect(flashAlpha(flash, 49)).toBe(0.07);
    expect(flashAlpha(flash, 50)).toBe(0);
  });
});

describe('a reduced flash (Reduce flashes on)', () => {
  it("a full game flash (camera.flash: the colour at full strength) becomes a 30% wash fading over 0.5 s", () => {
    expect(REDUCED_FLASH_ALPHA).toBe(0.3);
    expect(REDUCED_FLASH_MS).toBe(500);
    const wash = reducedFlash({ strength: 1, durationMs: 250, decay: true });
    expect(wash).toEqual({ strength: 0.3, durationMs: 500, decay: true });
    expect(flashAlpha(wash, 0)).toBe(0.3);
    expect(flashAlpha(wash, 250)).toBeCloseTo(0.15);
    expect(flashAlpha(wash, 500)).toBe(0);
  });

  it('never above 30%, always fading, over at least 0.5 s; a long flash keeps its length', () => {
    expect(reducedFlash({ strength: 0.07, durationMs: 50, decay: false })).toEqual({ strength: 0.07, durationMs: 500, decay: true });
    expect(reducedFlash({ strength: 0.45, durationMs: 800, decay: false })).toEqual({ strength: 0.3, durationMs: 800, decay: true });
  });

  it("every one of the intro's flashes (the real cues file): never above 30% and never brighter than a moment before", () => {
    const flashes = readIntroCues(readPublicJson(INTRO_CUES.file)).filter((cue) => cue.kind === 'flash');
    expect(flashes.length).toBe(3);
    for (const cue of flashes) {
      const reduced = reducedFlash({ strength: cue.strength, durationMs: cue.durationS * 1000, decay: cue.decay });
      for (let ms = 1; ms <= 600; ms++) {
        expect(flashAlpha(reduced, ms)).toBeLessThanOrEqual(REDUCED_FLASH_ALPHA);
        expect(flashAlpha(reduced, ms)).toBeLessThanOrEqual(flashAlpha(reduced, ms - 1));
      }
    }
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
