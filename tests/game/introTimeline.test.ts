// The intro's rules (src/game/introTimeline.ts): reading the cues, which cues are due, keeping the
// soundtrack with the video, when the intro may start, and the skip hint. The real cues file is
// checked against the pack in assets.test.ts.
import { describe, expect, it } from 'vitest';
import { DEFAULT_BINDINGS, keyHint, keyLabel } from '../../src/game/input/bindings';
import {
  MAX_DRIFT_S,
  SKIP_BAR,
  SKIP_HINT_FADE_MS,
  SKIP_HINT_SHOW_MS,
  cuesDue,
  introCanStart,
  readIntroCues,
  skipHintAlpha,
  soundtrackFix,
  type IntroCue,
  type IntroReadiness,
} from '../../src/game/introTimeline';
import { introSkipHint } from '../../src/game/screenText';
import { widthIn } from './gameFonts';
import { bindableKeysByWidth } from './phaserKeys';

const shake = { t: 52.949, kind: 'shake', dur: 2.2, px: 1, strength: 0.25, decay: false };
const flash = { t: 55.249, kind: 'flash', dur: 0.18, strength: 0.45, color: '#ffd9d9', decay: true };

describe('reading intro_cues.json', () => {
  it('reads shakes (amplitude in px) and flashes (strength, colour as a number), sorted by time', () => {
    expect(readIntroCues({ note: 'any', events: [flash, shake] })).toEqual([
      { kind: 'shake', atS: 52.949, durationS: 2.2, px: 1, decay: false },
      { kind: 'flash', atS: 55.249, durationS: 0.18, strength: 0.45, color: 0xffd9d9, decay: true },
    ]);
  });

  it('refuses a broken file with a message naming the problem', () => {
    const broken: [unknown, RegExp][] = [
      [{}, /events/],
      [{ events: [5] }, /event 0 must be an object/],
      [{ events: [{ ...shake, t: -1 }] }, /"t"/],
      [{ events: [{ ...shake, dur: 0 }] }, /"dur"/],
      [{ events: [{ ...shake, decay: 'yes' }] }, /"decay"/],
      [{ events: [{ ...shake, px: undefined }] }, /"px"/],
      [{ events: [{ ...flash, strength: 1.5 }] }, /"strength"/],
      [{ events: [{ ...flash, color: 'red' }] }, /"color"/],
      [{ events: [{ ...flash, kind: 'zoom' }] }, /"kind"/],
      [{ events: [shake, { ...flash, dur: -1 }] }, /event 1/],
    ];
    for (const [json, message] of broken) expect(() => readIntroCues(json), JSON.stringify(json)).toThrow(message);
  });
});

describe('which cues are due', () => {
  const cues = readIntroCues({ events: [{ ...shake, t: 0 }, shake, flash, { ...shake, t: 55.249, dur: 0.5, px: 4, decay: true }] });

  it('a cue starts once, in the frame whose window holds its time', () => {
    expect(cuesDue(cues, 52.9, 52.95).map((cue) => cue.atS)).toEqual([52.949]);
    expect(cuesDue(cues, 52.95, 53)).toEqual([]);
  });

  it('two cues at the same time start together (the flash and the shake of "ENOUGH!")', () => {
    expect(cuesDue(cues, 55.24, 55.26).map((cue) => cue.kind).sort()).toEqual(['flash', 'shake']);
  });

  it('a cue at 0 s plays: the first window starts below 0', () => {
    expect(cuesDue(cues, -1, 0).map((cue) => cue.atS)).toEqual([0]);
  });

  it('after a jump, one still running plays and one already over does not', () => {
    // At 55.45 s the 2.2 s shake from 52.949 s and the 0.18 s flash are over; the 0.5 s shake is still on.
    expect(cuesDue(cues, 50, 55.45).map((cue) => `${cue.kind}@${cue.atS}`)).toEqual(['shake@55.249']);
  });

  it('walking the whole video frame by frame (60 fps) starts every cue exactly once', () => {
    const started: IntroCue[] = [];
    let last = -1;
    for (let frame = 0; frame <= 185 * 60; frame++) {
      const now = frame / 60;
      started.push(...cuesDue(cues, last, now));
      last = now;
    }
    expect(started).toEqual(cues);
  });
});

describe('keeping the soundtrack with the video (the video is the clock)', () => {
  it('nothing to do while they are within the margin', () => {
    expect(MAX_DRIFT_S).toBe(0.2);
    expect(soundtrackFix(10, 10.15, false)).toEqual({ kind: 'none' });
    expect(soundtrackFix(10.15, 10, false)).toEqual({ kind: 'none' });
  });

  it('a soundtrack ahead of the video (it is buffering) waits; it plays on from the video time once the video catches up', () => {
    expect(soundtrackFix(10, 10.25, false)).toEqual({ kind: 'wait' });
    expect(soundtrackFix(10.1, 10.25, true)).toEqual({ kind: 'none' });
    expect(soundtrackFix(10.26, 10.25, true)).toEqual({ kind: 'resume', atS: 10.26 });
  });

  it('a soundtrack behind the video jumps to it', () => {
    expect(soundtrackFix(12, 11.7, false)).toEqual({ kind: 'jump', toS: 12 });
  });

  it('through a 2 s stall the two never drift more than the margin and a frame apart', () => {
    let videoS = 0;
    let soundS = 0;
    let waiting = false;
    const frame = 1 / 60;
    let worst = 0;
    for (let step = 0; step < 20 * 60; step++) {
      const stalled = step >= 5 * 60 && step < 7 * 60;
      if (!stalled) videoS += frame;
      if (!waiting) soundS += frame;
      const fix = soundtrackFix(videoS, soundS, waiting);
      if (fix.kind === 'wait') waiting = true;
      if (fix.kind === 'resume') {
        soundS = fix.atS;
        waiting = false;
      }
      if (fix.kind === 'jump') soundS = fix.toS;
      worst = Math.max(worst, Math.abs(soundS - videoS));
    }
    expect(worst).toBeLessThanOrEqual(MAX_DRIFT_S + frame + 1e-9);
    expect(waiting).toBe(false);
    expect(Math.abs(soundS - videoS)).toBeLessThan(frame + 1e-9);
  });
});

describe('when the intro may start', () => {
  const ready: IntroReadiness = { videoCanPlay: true, soundtrack: 'ready', cues: 'ready', musicQuiet: true };

  it('once the video can play through, the soundtrack and cues are in and the title theme has faded', () => {
    expect(introCanStart(ready)).toBe(true);
    expect(introCanStart({ ...ready, videoCanPlay: false })).toBe(false);
    expect(introCanStart({ ...ready, soundtrack: 'loading' })).toBe(false);
    expect(introCanStart({ ...ready, cues: 'loading' })).toBe(false);
    expect(introCanStart({ ...ready, musicQuiet: false })).toBe(false);
  });

  it('a soundtrack or cues file that failed does not hold it up (it plays without them)', () => {
    expect(introCanStart({ ...ready, soundtrack: 'failed', cues: 'failed' })).toBe(true);
  });
});

describe('the skip hint', () => {
  it('shows for 4 s after the video starts or a key is pressed, then fades out over 0.4 s', () => {
    expect(SKIP_HINT_SHOW_MS).toBe(4000);
    expect(SKIP_HINT_FADE_MS).toBe(400);
    expect(skipHintAlpha(0)).toBe(1);
    expect(skipHintAlpha(3999)).toBe(1);
    expect(skipHintAlpha(4200)).toBeCloseTo(0.5);
    expect(skipHintAlpha(4400)).toBe(0);
    expect(skipHintAlpha(60_000)).toBe(0);
    for (let ms = 1; ms <= 5000; ms += 10) expect(skipHintAlpha(ms)).toBeLessThanOrEqual(skipHintAlpha(ms - 1));
  });

  it('names the skip key in use, and fits left of its bar with the widest key Phaser has', () => {
    expect(introSkipHint(keyHint(DEFAULT_BINDINGS, 'skip'))).toBe('Hold Space to skip');
    const [widest = 'SPACE'] = bindableKeysByWidth('outline');
    const hint = introSkipHint(keyLabel(widest));
    // The 480 px screen (display.ts imports Phaser, so not from there), less the bar and both margins.
    const room = 480 - 2 * SKIP_BAR.margin - SKIP_BAR.width - SKIP_BAR.gap;
    expect(widthIn('outline', hint), hint).toBeLessThanOrEqual(room);
  });
});
