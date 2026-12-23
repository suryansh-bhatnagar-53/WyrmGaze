// The Gaze on screen (src/game/gazeTimeline.ts): the red edge and the HUD eyes' frames, driven by
// the real rules' state tick by tick. Suryansh's D4: a soft pulse, never a flash.
import { describe, expect, it } from 'vitest';
import type { EnemyType } from '../../src/core/enemy';
import { gazeTimingOf } from '../../src/core/trials/finalTrial';
import { GAZE_RISE_TICKS, createTheGaze, gazeTiming, type TheGaze } from '../../src/core/trials/theGaze';
import { GAZE_RISE_MS, msToTicks } from '../../src/core/tuning';
import { CARD_DEMOS, startDemo } from '../../src/game/cardDemos';
import { allEnemyTypes, challengeById, demoMazeById } from '../../src/game/content';
import {
  BOW_DOWN_MS,
  GAZE_WARNING_SOUND_MS,
  OPEN_EDGE_ALPHA,
  SPOTTED_EDGE_ALPHA,
  bowFrame,
  gazeEdgeAlpha,
  gazeEyeFrame,
  spottedPulse,
} from '../../src/game/gazeTimeline';

const TIMING = gazeTiming({ firstWarningMs: 7000, warningMs: 1000, openMs: 2000, cycleMs: 10000 });

/** The edge's strength on every tick from 1 to `ticks`, the gaze's state stepped as the sim would. */
function edgeOverTime(ticks: number, spotAt: number | null = null, reduceFlashes = false): number[] {
  const gaze: TheGaze = createTheGaze(TIMING);
  // No hatchlings: the edge doesn't depend on them (onTick looks for who has bowed).
  const sim = { elapsedTicks: 0, hunters: [] } as unknown as Parameters<NonNullable<TheGaze['onTick']>>[0];
  const alphas: number[] = [];
  for (let t = 1; t <= ticks; t++) {
    sim.elapsedTicks = t;
    gaze.onTick?.(sim, []);
    if (t === spotAt) gaze.spottedTick = t;
    alphas.push(gazeEdgeAlpha(gaze, t, reduceFlashes));
  }
  return alphas;
}

describe('the red edge', () => {
  it('is off while the eyes are shut and during the warning', () => {
    const alphas = edgeOverTime(479);
    expect(Math.max(...alphas)).toBe(0);
  });

  it('fades in as the eyes open, stays faint, and fades out after they shut', () => {
    const alphas = edgeOverTime(700);
    expect(alphas[480 - 1]).toBe(0);
    expect(alphas[500 - 1]).toBeCloseTo(OPEN_EDGE_ALPHA);
    expect(alphas[599 - 1]).toBeCloseTo(OPEN_EDGE_ALPHA);
    expect(alphas[605 - 1]).toBeGreaterThan(0);
    expect(alphas[620 - 1]).toBe(0);
  });

  it('swells when the hero is seen and settles back within a second', () => {
    const alphas = edgeOverTime(700, 500);
    const peak = Math.max(...alphas);
    expect(peak).toBeCloseTo(OPEN_EDGE_ALPHA + SPOTTED_EDGE_ALPHA);
    expect(alphas.indexOf(peak) + 1).toBe(515); // 0.25 s after being seen
    expect(alphas[560 - 1]).toBeCloseTo(OPEN_EDGE_ALPHA); // back to the open edge 1 s after
  });

  it('never jumps: at most 0.04 between one tick and the next (a pulse, not a flash)', () => {
    const alphas = edgeOverTime(1300, 500);
    for (let i = 1; i < alphas.length; i++) {
      expect(Math.abs((alphas[i] ?? 0) - (alphas[i - 1] ?? 0)), `tick ${i + 1}`).toBeLessThanOrEqual(0.04);
    }
  });

  it('with Reduce flashes, has no swell when the hero is seen: never above the open edge (D9)', () => {
    const reduced = edgeOverTime(1300, 500, true);
    expect(Math.max(...reduced)).toBeCloseTo(OPEN_EDGE_ALPHA);
    // Otherwise the same edge: it still shows when the eyes are open.
    const normalNoSighting = edgeOverTime(1300);
    reduced.forEach((alpha, i) => expect(alpha, `tick ${i + 1}`).toBeCloseTo(normalNoSighting[i] ?? 0));
  });

  it('pulses only after a sighting', () => {
    expect(spottedPulse(null)).toBe(0);
    expect(spottedPulse(-1)).toBe(0);
    expect(spottedPulse(0)).toBe(0);
    expect(spottedPulse(15)).toBe(1);
    expect(spottedPulse(60)).toBe(0);
  });
});

describe("the HUD eyes' frame", () => {
  it('is shut, half open for the warning, and wide open looking at the hero', () => {
    expect(gazeEyeFrame('shut', '+1')).toBe('shut');
    expect(gazeEyeFrame('warning', '-2')).toBe('half');
    expect(gazeEyeFrame('open', '-2')).toBe('wide-2');
    expect(gazeEyeFrame('open', '+0')).toBe('wide+0');
  });
});

describe("a hatchling's bow (sprites/hatchling: bow0, bow1)", () => {
  const NONE = new Map<string, number>();

  it('is bow0 (the head going down) for about 0.1 s from the tick it came to rest, then bow1 (bowed)', () => {
    const gaze = { bowedAt: new Map([['a', 500]]), roseAt: NONE };
    expect(BOW_DOWN_MS).toBe(100);
    expect(msToTicks(BOW_DOWN_MS)).toBe(6);
    expect(bowFrame(gaze, 'a', 500)).toBe('bow0');
    expect(bowFrame(gaze, 'a', 505)).toBe('bow0');
    expect(bowFrame(gaze, 'a', 506)).toBe('bow1');
    expect(bowFrame(gaze, 'a', 599)).toBe('bow1');
  });

  it('is bow0 for about 0.08 s as it rises (the hero moved, or the eyes shut), the ticks the rules hold it, then its usual sprite', () => {
    const gaze = { bowedAt: NONE, roseAt: new Map([['a', 600]]) };
    expect(GAZE_RISE_MS).toBe(80);
    expect(GAZE_RISE_TICKS).toBe(5);
    expect(bowFrame(gaze, 'a', 600)).toBe('bow0');
    expect(bowFrame(gaze, 'a', 604)).toBe('bow0');
    expect(bowFrame(gaze, 'a', 605)).toBeNull();
    expect(bowFrame(gaze, 'a', 1000)).toBeNull();
  });

  it("is none for a hatchling that hasn't bowed (still stepping, or the eyes not open), and bowing again wins over an old rise", () => {
    expect(bowFrame({ bowedAt: new Map([['a', 500]]), roseAt: NONE }, 'b', 520)).toBeNull();
    expect(bowFrame({ bowedAt: NONE, roseAt: NONE }, 'a', 520)).toBeNull();
    expect(bowFrame({ bowedAt: new Map([['a', 1090]]), roseAt: new Map([['a', 1088]]) }, 'a', 1090)).toBe('bow0');
  });

  it('follows the rules tick by tick: bow0, bow1, then bow0 again for a moment as the eyes shut', () => {
    const gaze = createTheGaze(TIMING);
    const hunter = { id: 'a', alive: true, from: { x: 1, y: 1 }, to: { x: 1, y: 1 }, progress: 0 };
    const sim = { elapsedTicks: 0, hunters: [hunter] } as unknown as Parameters<NonNullable<TheGaze['onTick']>>[0];
    const changes: string[] = [];
    let last: string | null = null;
    for (let t = 1; t <= 700; t++) {
      sim.elapsedTicks = t;
      gaze.onTick?.(sim, []);
      const frame = bowFrame(gaze, 'a', t);
      if (frame !== last) changes.push(`${String(frame)}@${t}`);
      last = frame;
    }
    // Standing still, it comes to rest bowed in the tick the eyes open (480) and rises as they shut (600).
    expect(changes).toEqual(['bow0@480', 'bow1@486', 'bow0@600', 'null@605']);
  });
});

describe('the warning sound', () => {
  // gaze_warning starts in the tick the warning starts and cuts off sharp as the eyes open, so the
  // warning must last exactly as long as the sound: in the maze and in the card's demo.
  it('lasts exactly as long as the warning (1.0 s), in the maze and in the demo', () => {
    const maze = gazeTimingOf(challengeById('the-gaze'));
    expect(maze.warningTicks).toBe(msToTicks(GAZE_WARNING_SOUND_MS));
    const demo = startDemo('the-gaze', demoMazeById(CARD_DEMOS['the-gaze'].mazeId), allEnemyTypes()[0] as EnemyType, challengeById);
    if (demo.trial.kind !== 'the-gaze') throw new Error('not The Gaze');
    expect(demo.trial.rules.timing.warningTicks).toBe(msToTicks(GAZE_WARNING_SOUND_MS));
  });
});
