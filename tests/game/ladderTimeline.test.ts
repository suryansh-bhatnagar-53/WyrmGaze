// The ladder between mazes: its timeline (src/game/ladderTimeline.ts), run on the pack's own
// ladder.json. Times in ms from the scene's start; distances in scene cells down the shaft.
import { describe, expect, it } from 'vitest';
import { readPublicJson } from '../../scripts/publicFiles.js';
import { LADDER_SPEC } from '../../src/game/assets/manifest';
import {
  FADE_MS,
  HOLD_MS,
  MIN_CLIMB_MS,
  STRIP_REPEAT_CELLS,
  ladderMoment,
  ladderTiming,
  landingPlan,
  readLadderSpec,
} from '../../src/game/ladderTimeline';

const spec = readLadderSpec(readPublicJson(LADDER_SPEC.file));
/** The game's 270 px screen at 2 px per cell. */
const SCREEN_CELLS = 270 / spec.scale;
const timing = ladderTiming(spec, SCREEN_CELLS);

describe('ladderTiming (the pack: a rung of 8 cells every 0.3 s, hero feet at 84, floor at row 44)', () => {
  it('climbs a cell every 37.5 ms, and the approach is the last 96 cells (3.6 s)', () => {
    expect(timing.msPerCell).toBe(37.5);
    expect(timing.placeBelow).toBe(136);
    expect(timing.landedAbove).toBe(40);
    expect(timing.approachMs).toBe(3600);
    expect(timing.slotMs).toBe(3600);
  });

  it('starts the camera so that a minimum climb ends with the bottom piece on a join', () => {
    expect(timing.startCameraTop).toBe(24);
    const minClimbCells = MIN_CLIMB_MS / timing.msPerCell;
    expect((timing.startCameraTop + minClimbCells + timing.placeBelow) % STRIP_REPEAT_CELLS).toBe(0);
  });
});

describe('the ladder when the next maze is already loaded', () => {
  const at = (ms: number) => ladderMoment(timing, ms, 0, null);

  it('climbs for the minimum 1.2 s with no bottom in sight', () => {
    expect(at(0)).toMatchObject({ phase: 'climb', cameraTop: 24, bottomTop: null, heroFrame: 'climb0', fade: 0, canSkip: true });
    expect(at(MIN_CLIMB_MS - 1)).toMatchObject({ phase: 'climb', bottomTop: null });
  });

  it('then approaches for 3.6 s, lands at 4.8 s, holds 0.5 s and fades 0.4 s: 5.7 s in all', () => {
    expect(at(MIN_CLIMB_MS)).toMatchObject({ phase: 'approach', cameraTop: 56, bottomTop: 192 });
    expect(at(4799)).toMatchObject({ phase: 'approach', landed: false });
    expect(at(4800)).toMatchObject({ phase: 'hold', landed: true, heroFrame: 'stand', cameraTop: 152 });
    expect(at(4800 + HOLD_MS)).toMatchObject({ phase: 'fade', fade: 0, canSkip: false });
    expect(at(4800 + HOLD_MS + FADE_MS / 2).fade).toBeCloseTo(0.5);
    expect(at(5700)).toMatchObject({ phase: 'done', fade: 1 });
    expect(landingPlan(timing, 0, null)).toEqual({ approachStartMs: 1200, landMs: 4800, fadeStartMs: 5300, endMs: 5700, bottomTop: 192 });
  });

  it("lands with the hero's feet on the floor row, and never scrolls past it", () => {
    const landed = at(4800);
    expect((landed.bottomTop ?? NaN) + spec.bottom.groundRow - landed.cameraTop).toBe(spec.hero.y + spec.hero.h);
    expect(at(5600).cameraTop).toBe(landed.cameraTop);
  });

  it('plays the climb frames every 0.15 s (two rungs a cycle), then stands', () => {
    expect([0, 150, 300, 450, 600].map((ms) => at(ms).heroFrame)).toEqual(['climb0', 'climb1', 'climb2', 'climb3', 'climb0']);
    expect(at(5000).heroFrame).toBe('stand');
  });
});

describe('the ladder as the loading screen', () => {
  it('keeps climbing while the art is on its way', () => {
    for (const ms of [0, 1200, 5000, 30_000]) {
      expect(ladderMoment(timing, ms, null, null)).toMatchObject({ phase: 'climb', bottomTop: null, canSkip: false, fade: 0 });
    }
  });

  it('starts the approach at the first 3.6 s slot (1.2, 4.8, 8.4 s …) at or after the art', () => {
    expect(landingPlan(timing, 1200, null).approachStartMs).toBe(1200);
    expect(landingPlan(timing, 2000, null)).toMatchObject({ approachStartMs: 4800, landMs: 8400, endMs: 9300 });
    expect(landingPlan(timing, 4800, null).approachStartMs).toBe(4800);
    expect(landingPlan(timing, 4801, null).approachStartMs).toBe(8400);
    // Two failed 10 s tries: the maze then starts with placeholder blocks, after the same landing.
    expect(landingPlan(timing, 20_000, null)).toMatchObject({ approachStartMs: 22_800, endMs: 27_300 });
  });

  it('ends 4.5–8.1 s after the art is ready, unless skipped', () => {
    for (let readyAt = 1200; readyAt < 30_000; readyAt += 77) {
      const wait = landingPlan(timing, readyAt, null).endMs - readyAt;
      expect(wait).toBeGreaterThanOrEqual(4500);
      expect(wait).toBeLessThanOrEqual(8100);
    }
  });

  it('always stacks the bottom piece out of sight, on a join row', () => {
    for (let readyAt = 0; readyAt < 30_000; readyAt += 137) {
      const plan = landingPlan(timing, readyAt, null);
      const placedAt = ladderMoment(timing, plan.approachStartMs, readyAt, null);
      expect(plan.bottomTop - placedAt.cameraTop).toBeGreaterThan(SCREEN_CELLS);
      expect(plan.bottomTop % STRIP_REPEAT_CELLS).toBeCloseTo(0, 6);
      // Out of sight a moment before, too: nothing pops into view.
      expect(ladderMoment(timing, plan.approachStartMs - 1, readyAt, null).bottomTop).toBeNull();
    }
  });

  it('climbs at one steady speed, without a jump when the art arrives or the approach starts', () => {
    const readyAt = 3000;
    for (let ms = 0; ms < 8400; ms += 25) {
      const step = ladderMoment(timing, ms + 25, readyAt, null).cameraTop - ladderMoment(timing, ms, readyAt, null).cameraTop;
      expect(step).toBeCloseTo(25 / timing.msPerCell);
    }
  });
});

describe('skipping with Enter or Space', () => {
  it('is only allowed once the art is ready', () => {
    expect(ladderMoment(timing, 1999, null, null).canSkip).toBe(false);
    expect(ladderMoment(timing, 2000, 2000, null).canSkip).toBe(true);
  });

  it('jumps to the fade: 0.4 s to the maze, the hero still climbing under it', () => {
    const skipAt = 2500;
    expect(landingPlan(timing, 2000, skipAt)).toMatchObject({ fadeStartMs: 2500, endMs: 2900 });
    const fading = ladderMoment(timing, 2700, 2000, skipAt);
    expect(fading).toMatchObject({ phase: 'fade', landed: false, canSkip: false });
    expect(fading.fade).toBeCloseTo(0.5);
    expect(ladderMoment(timing, 2900, 2000, skipAt).phase).toBe('done');
  });

  it('shortens the hold, but never lengthens the scene', () => {
    expect(landingPlan(timing, 0, 5000)).toMatchObject({ fadeStartMs: 5000, endMs: 5400 });
    expect(landingPlan(timing, 0, 9000).endMs).toBe(5700);
  });

  it('ignores a press from before the art was ready', () => {
    expect(landingPlan(timing, 2000, 1500).endMs).toBe(9300);
  });
});

describe("ladder.json's numbers the timeline relies on", () => {
  it('the strip looks the same every 96 cells: torches, bricks (16) and rungs (8) all repeat', () => {
    expect(spec.strip.h % STRIP_REPEAT_CELLS).toBe(0);
    expect(STRIP_REPEAT_CELLS % 16).toBe(0);
    expect(STRIP_REPEAT_CELLS % spec.climb.rungSpacing).toBe(0);
    const key = (x: number, y: number): string => `${x},${y}`;
    const torches = new Set(spec.torchesInStrip.map((t) => key(t.x, t.y)));
    for (const t of spec.torchesInStrip) expect(torches, `${t.x},${t.y}`).toContain(key(t.x, (t.y + STRIP_REPEAT_CELLS) % spec.strip.h));
  });

  it('once landed, the bottom piece reaches the bottom of the screen (no strip shows below it)', () => {
    expect(timing.landedAbove + spec.bottom.h).toBeGreaterThanOrEqual(SCREEN_CELLS);
  });

  it('readLadderSpec refuses a broken file with a clear message', () => {
    expect(() => readLadderSpec([])).toThrow(/ladder.json/);
    expect(() => readLadderSpec({ ...(readPublicJson(LADDER_SPEC.file) as object), climb: { rungSpacing: 8 } })).toThrow(/climb.secondsPerRung/);
  });
});
