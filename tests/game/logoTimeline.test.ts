// The SURYABIT GAMES logo's timeline (game/logoTimeline.ts), with the pack's own frame durations.
import { describe, expect, it } from 'vitest';
import { readPublicJson } from '../../scripts/publicFiles.js';
import { LOGO_ATLAS } from '../../src/game/assets/manifest';
import { LOGO_END_MS, LOGO_FADE_IN_AT_MS, LOGO_FADE_OUT_AT_MS, logoMoment, readFrameDurations } from '../../src/game/logoTimeline';

const json = readPublicJson(LOGO_ATLAS.frames) as { frames: Record<string, unknown>; meta: unknown };
const durations = readFrameDurations(json.meta);

describe('the logo flicker', () => {
  it("reads the pack's durations, one per frame, frames named flicker0 … flicker3 (LogoScene's names)", () => {
    expect(durations).toEqual([140, 110, 150, 120]);
    expect(Object.keys(json.frames)).toEqual(durations.map((_, index) => `flicker${index}`));
  });

  it('shows each frame for its own duration, then loops', () => {
    const frameAt = (ms: number): number => logoMoment(ms, durations).frame;
    expect([0, 139, 140, 249, 250, 399, 400, 519].map(frameAt)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
    expect([520, 659, 660, 1039, 1040].map(frameAt)).toEqual([0, 0, 1, 3, 0]);
  });

  it('refuses a meta without proper durations', () => {
    expect(() => readFrameDurations(undefined)).toThrow('meta.frameDurationsMs');
    expect(() => readFrameDurations({ frameDurationsMs: [] })).toThrow('meta.frameDurationsMs');
    expect(() => readFrameDurations({ frameDurationsMs: [140, 0] })).toThrow('[1] must be more than 0');
  });
});

describe('the logo fades with the sting', () => {
  const alphaAt = (ms: number): number => logoMoment(ms, durations).alpha;

  it('is black while the match is struck, fades in as the torch catches (0.12 s), and is full by 0.3 s', () => {
    expect(alphaAt(0)).toBe(0);
    expect(alphaAt(LOGO_FADE_IN_AT_MS - 1)).toBe(0);
    expect(alphaAt(210)).toBeCloseTo(0.5);
    expect(alphaAt(300)).toBe(1);
  });

  it('stays until after the sting (1.6 s), fades out, and is done at 2.2 s, not before', () => {
    expect(alphaAt(1600)).toBe(1);
    expect(alphaAt(LOGO_FADE_OUT_AT_MS)).toBe(1);
    expect(alphaAt(2050)).toBeCloseTo(0.5);
    expect(LOGO_END_MS).toBe(2200);
    expect(logoMoment(LOGO_END_MS - 1, durations).done).toBe(false);
    expect(logoMoment(LOGO_END_MS, durations)).toMatchObject({ alpha: 0, done: true });
  });

  it('never jumps: at 60 fps the brightness changes by at most a tenth a frame (no flash)', () => {
    let previous = alphaAt(0);
    for (let ms = 0; ms <= LOGO_END_MS; ms += 1000 / 60) {
      const alpha = alphaAt(ms);
      expect(Math.abs(alpha - previous), `${ms.toFixed(0)} ms`).toBeLessThanOrEqual(0.1);
      previous = alpha;
    }
  });
});
