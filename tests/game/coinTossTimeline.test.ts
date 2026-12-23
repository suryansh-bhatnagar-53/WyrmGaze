import { describe, expect, it } from 'vitest';
import {
  BLINK_AT_MS,
  COIN_CUES,
  COIN_HIGH_Y,
  COIN_REST_Y,
  coinPose,
  cuesBetween,
  eyesBlinkFrame,
  eyesLook,
  FLIP_AT_MS,
  HALF_TURN_MS,
  HEARTBEAT_STOP_MS,
  LAND_AT_MS,
  SPIN_FROM_MS,
  type CoinFrame,
} from '../../src/game/coinTossTimeline';
import { MAX_FACE_CHANGES_PER_SECOND } from '../../src/game/comfort';

/** Every 4 ms from the start to a second after the blink. */
const TIMES = Array.from({ length: Math.ceil((BLINK_AT_MS + 1000) / 4) }, (_, i) => i * 4);
const RESULTS = ['challenge', 'lavaRush'] as const;

describe('the coin toss: sounds', () => {
  it("plays ASSETS.md's order: heartbeat, flip, spin, land, then the heartbeat stops", () => {
    expect(COIN_CUES.map((entry) => entry.cue)).toEqual(['heartbeatStart', 'flip', 'spinStart', 'land', 'heartbeatStop']);
    const times = COIN_CUES.map((entry) => entry.atMs);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(times[0]).toBe(0);
    expect(new Set(times).size).toBe(times.length);
  });

  it('hands out every cue exactly once, frame by frame', () => {
    const played: string[] = [];
    for (let i = 1; i < TIMES.length; i++) played.push(...cuesBetween(TIMES[i - 1] ?? 0, TIMES[i] ?? 0));
    played.unshift(...cuesBetween(-1, 0));
    expect(played).toEqual(COIN_CUES.map((entry) => entry.cue));
  });
});

/** The times (ms) a sigil comes into view: a face frame after an edge frame, or as the coin appears. */
function faceAppearances(result: (typeof RESULTS)[number], reduceFlashes: boolean): number[] {
  const isFace = (frame: CoinFrame) => frame === 'eye' || frame === 'flame';
  const times: number[] = [];
  let wasFace = false;
  for (let ms = FLIP_AT_MS; ms <= LAND_AT_MS + 1000; ms++) {
    const face = isFace(coinPose(ms, result, reduceFlashes).frame);
    if (face && !wasFace) times.push(ms);
    wasFace = face;
  }
  return times;
}

/** The most appearances inside any one second. */
function mostInOneSecond(times: readonly number[]): number {
  return Math.max(...times.map((start) => times.filter((t) => t >= start && t < start + 1000).length));
}

describe('the coin toss with Reduce flashes (D9)', () => {
  it.each(RESULTS)('shows a sigil at most MAX_FACE_CHANGES_PER_SECOND times in any second (%s)', (result) => {
    expect(mostInOneSecond(faceAppearances(result, true))).toBeLessThanOrEqual(MAX_FACE_CHANGES_PER_SECOND);
  });

  it.each(RESULTS)('still spins and lands on the same side at the same moment, on the same path (%s)', (result) => {
    expect(faceAppearances(result, true).length).toBeGreaterThan(4);
    for (let ms = 0; ms <= LAND_AT_MS + 500; ms += 4) {
      const reduced = coinPose(ms, result, true);
      const normal = coinPose(ms, result);
      expect({ x: reduced.x, y: reduced.y, visible: reduced.visible, landed: reduced.landed }).toEqual({
        x: normal.x,
        y: normal.y,
        visible: normal.visible,
        landed: normal.landed,
      });
      if (ms >= LAND_AT_MS) expect(reduced.frame).toBe(normal.frame);
    }
  });

  it('is only the reduced setting: the normal spin shimmers about 7 times a second', () => {
    expect(mostInOneSecond(faceAppearances('challenge', false))).toBeGreaterThanOrEqual(6);
  });
});

describe('the coin toss: the coin', () => {
  it.each(RESULTS)('lands showing the sigil of %s, and stays on it', (result) => {
    const sigil = result === 'challenge' ? 'eye' : 'flame';
    for (const ms of TIMES.filter((t) => t >= LAND_AT_MS)) {
      expect(coinPose(ms, result)).toMatchObject({ frame: sigil, landed: true, x: 0, y: COIN_REST_Y });
    }
    expect(coinPose(LAND_AT_MS - 1, result).landed).toBe(false);
  });

  it('is hidden until the flip, then rises from below the screen, spins high up and drops onto its spot', () => {
    for (const ms of TIMES.filter((t) => t < FLIP_AT_MS)) expect(coinPose(ms, 'challenge').visible).toBe(false);
    expect(coinPose(FLIP_AT_MS, 'challenge').y).toBeGreaterThan(270);
    expect(coinPose(SPIN_FROM_MS, 'challenge').y).toBe(COIN_HIGH_Y);
    for (const ms of TIMES.filter((t) => t >= FLIP_AT_MS)) {
      const { y } = coinPose(ms, 'challenge');
      // Drawn 48 px tall at 2×: never up into the eyes (52–84 px).
      expect(y - 24).toBeGreaterThan(84);
      expect(y).toBeLessThanOrEqual(300);
    }
  });

  it.each(RESULTS)('turns smoothly while it flies (%s): one step at a time between face and edge-on', (result) => {
    const turn = (frame: CoinFrame): number => (frame === 'eye' || frame === 'flame' ? 0 : Number(frame.slice(4)) + 1);
    let faceOnMoments = 0;
    let before = coinPose(FLIP_AT_MS, result);
    let lastFace = before.frame;
    for (let ms = FLIP_AT_MS + 1; ms <= LAND_AT_MS; ms++) {
      const now = coinPose(ms, result);
      expect(Math.abs(turn(now.frame) - turn(before.frame))).toBeLessThanOrEqual(1);
      if (turn(now.frame) === 0 && turn(before.frame) !== 0) {
        // Each half turn shows the other sigil.
        faceOnMoments++;
        expect(now.frame).not.toBe(lastFace);
        lastFace = now.frame;
      }
      before = now;
    }
    // A face catches the light about 7 times a second, like coin_spin_loop's shimmer.
    expect(1000 / HALF_TURN_MS).toBeCloseTo(7, 0);
    expect(faceOnMoments).toBe(Math.round((LAND_AT_MS - FLIP_AT_MS) / HALF_TURN_MS));
  });

  it('shows both sigils on the way, so the flight gives nothing away', () => {
    for (const result of RESULTS) {
      const sides = new Set(TIMES.filter((t) => t >= FLIP_AT_MS && t < LAND_AT_MS).map((t) => coinPose(t, result).frame));
      expect([...sides].sort()).toEqual(['edge0', 'edge1', 'edge2', 'eye', 'flame']);
    }
  });
});

describe('the coin toss: the eyes', () => {
  it('follow the coin from side to side', () => {
    const looks = new Set<number>();
    for (const ms of TIMES) {
      const look = eyesLook(ms, 'lavaRush');
      const { x } = coinPose(ms, 'lavaRush');
      expect(look).toBeGreaterThanOrEqual(-2);
      expect(look).toBeLessThanOrEqual(2);
      if (Math.abs(x) > 20) expect(Math.sign(look)).toBe(Math.sign(x));
      looks.add(look);
    }
    expect([...looks].sort((a, b) => a - b)).toEqual([-2, -1, 0, 1, 2]);
  });

  it('never blink until the coin has landed and the heartbeat stopped, then blink once: half, shut, half', () => {
    for (const ms of TIMES.filter((t) => t < HEARTBEAT_STOP_MS)) expect(eyesBlinkFrame(ms)).toBeNull();
    const blinking = TIMES.filter((t) => eyesBlinkFrame(t) !== null);
    expect(blinking.length).toBeGreaterThan(0);
    expect(Math.min(...blinking)).toBeGreaterThan(LAND_AT_MS);
    // One blink: the moments are all in a row, and the frames go half, shut, half.
    expect((blinking[blinking.length - 1] ?? 0) - (blinking[0] ?? 0)).toBeLessThan(200);
    const frames = blinking.map((t) => eyesBlinkFrame(t)).filter((frame, i, all) => frame !== all[i - 1]);
    expect(frames).toEqual(['half', 'shut', 'half']);
  });
});
