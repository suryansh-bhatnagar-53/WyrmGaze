import { describe, expect, it } from 'vitest';
import { judgeMood, MOOD_MAX, MOOD_MIN, type Verdict } from '../../src/core/scoring';
import {
  CHIP_GAP_MS,
  FORGE_WAIT_MS,
  judgementReveal,
  markerStops,
  MARKER_MOVE_MS,
  MOOD_ZONES,
  moodPosition,
  zoneAt,
} from '../../src/game/judgementTimeline';

const VERDICTS: Verdict[] = [3, 2, 1, 0, -1];

/** Every possible run of five verdicts: 5^5 = 3125. */
function everyRun(): Verdict[][] {
  let runs: Verdict[][] = [[]];
  for (let chip = 0; chip < 5; chip++) runs = runs.flatMap((run) => VERDICTS.map((verdict) => [...run, verdict]));
  return runs;
}

describe('the Judgement mood bar', () => {
  it('puts every mood from −5 to +15 inside the bar, in the zone that matches the judgement', () => {
    for (let mood = MOOD_MIN; mood <= MOOD_MAX; mood++) {
      const at = moodPosition(mood);
      expect(at).toBeGreaterThan(0);
      expect(at).toBeLessThan(1);
      expect(zoneAt(at), `mood ${mood}`).toBe(judgeMood(mood));
    }
  });

  it('has three zones, left to right, covering the whole bar with no gaps', () => {
    expect(MOOD_ZONES.map((zone) => zone.judgement)).toEqual(['bored', 'coinToss', 'impressed']);
    expect(MOOD_ZONES[0]?.from).toBe(0);
    expect(MOOD_ZONES[2]?.to).toBe(1);
    expect(MOOD_ZONES[0]?.to).toBe(MOOD_ZONES[1]?.from);
    expect(MOOD_ZONES[1]?.to).toBe(MOOD_ZONES[2]?.from);
  });

  it('moves the marker chip by chip (down for a −1) and ends on the mood, in the right zone, for every run', () => {
    // 3125 runs: the checks collect what's wrong, then one expect (25 000 expects would be slow).
    const wrong: string[] = [];
    let wentDown = false;
    for (const run of everyRun()) {
      const stops = markerStops(run);
      const mood = run.reduce<number>((sum, verdict) => sum + verdict, 0);
      const ok =
        stops.length === 5 &&
        stops[4] === mood &&
        stops.every((stop) => stop >= MOOD_MIN && stop <= MOOD_MAX) &&
        zoneAt(moodPosition(mood)) === judgeMood(mood);
      if (!ok) wrong.push(`${run.join(' ')} -> ${stops.join(' ')}`);
      wentDown ||= stops.some((stop, i) => i > 0 && stop < (stops[i - 1] ?? 0));
    }
    expect(wrong).toEqual([]);
    expect(wentDown).toBe(true);
    // An example: +3 +3 0 −1 +2 stops at 3, 6, 6, 5, 7: the coin, one short of impressed.
    expect(markerStops([3, 3, 0, -1, 2])).toEqual([3, 6, 6, 5, 7]);
    expect(judgeMood(7)).toBe('coinToss');
  });
});

describe('the Judgement reveal', () => {
  it('shows chips 1–4 on a beat, the Forge after a longer wait, then the outcome once the marker has settled', () => {
    const { chipAtMs, outcomeAtMs } = judgementReveal(5);
    expect(chipAtMs).toHaveLength(5);
    for (let i = 1; i < 4; i++) expect((chipAtMs[i] ?? 0) - (chipAtMs[i - 1] ?? 0)).toBe(CHIP_GAP_MS);
    expect((chipAtMs[4] ?? 0) - (chipAtMs[3] ?? 0)).toBe(FORGE_WAIT_MS);
    expect(FORGE_WAIT_MS).toBeGreaterThan(CHIP_GAP_MS);
    // Each slide finishes before the next chip comes.
    expect(MARKER_MOVE_MS).toBeLessThan(CHIP_GAP_MS);
    expect(outcomeAtMs).toBeGreaterThan((chipAtMs[4] ?? 0) + MARKER_MOVE_MS);
    // The whole reveal stays short: under 4 s.
    expect(outcomeAtMs).toBeLessThan(4000);
  });
});
