// Lights Out on screen and in the ears (src/game/lightsOutTimeline.ts): the fade, which hunters
// are drawn (Suryansh's D3: none outside the torch light), and how loud and from where a step is.
import { describe, expect, it } from 'vitest';
import {
  CUE_DISTANCE_PX,
  CUE_FADE_TICKS,
  HIDDEN_BELOW,
  LIGHTS_OUT_FADE_START_TICK,
  LIGHTS_OUT_FADE_TICKS,
  LOUDEST_STEP,
  MAX_PAN,
  QUIETEST_STEP,
  SEEN_FROM,
  drakeStepPan,
  drakeStepVolume,
  hunterVisibility,
  lightsGoOutOn,
  lightsOutDarkness,
  soundCueAlpha,
  soundCuePlace,
} from '../../src/game/lightsOutTimeline';
import { TORCH, falloff } from '../../src/game/render/light';

describe('the lights going out', () => {
  it('starts lit, fades from 0.3 s to 0.8 s, then stays dark', () => {
    expect(LIGHTS_OUT_FADE_START_TICK).toBe(18);
    expect(LIGHTS_OUT_FADE_TICKS).toBe(30);
    expect(lightsOutDarkness(0)).toBe(0);
    expect(lightsOutDarkness(18)).toBe(0);
    expect(lightsOutDarkness(33)).toBeCloseTo(0.5);
    expect(lightsOutDarkness(48)).toBe(1);
    expect(lightsOutDarkness(5000)).toBe(1);
  });

  it('plays its sound once, as the fade starts', () => {
    const ticks = Array.from({ length: 100 }, (_, t) => t).filter(lightsGoOutOn);
    expect(ticks).toEqual([18]);
  });
});

describe('which hunters are drawn', () => {
  const grey = (value: number) => [value, value, value] as const;

  it('draws every hunter before the lights go out', () => {
    expect(hunterVisibility(grey(0), 0)).toBe(1);
  });

  it('hides a hunter in the dark, draws one in the torch light, and fades between', () => {
    expect(hunterVisibility(grey(0.03), 1)).toBe(0); // the ambient alone
    expect(hunterVisibility(grey(HIDDEN_BELOW), 1)).toBe(0);
    expect(hunterVisibility(grey(SEEN_FROM), 1)).toBe(1);
    expect(hunterVisibility(grey(1.5), 1)).toBe(1);
    expect(hunterVisibility(grey((HIDDEN_BELOW + SEEN_FROM) / 2), 1)).toBeCloseTo(0.5);
  });

  it('goes by the brightest channel (lava light is mostly red)', () => {
    expect(hunterVisibility([0.4, 0.05, 0.02], 1)).toBe(1);
  });

  it('hides hunters gradually while the lights fade', () => {
    expect(hunterVisibility(grey(0), 0.5)).toBeCloseTo(0.5);
  });

  it('matches the torch: fully drawn up to about 4.3 tiles on a clear line, hidden from about 5.4', () => {
    const torchAt = (tiles: number) => falloff(tiles * 16, TORCH.radius) * TORCH.intensity + 0.03;
    expect(hunterVisibility(grey(torchAt(4.2)), 1)).toBe(1);
    expect(hunterVisibility(grey(torchAt(5.5)), 1)).toBe(0);
  });
});

describe("a hunter's steps in the dark", () => {
  it('is louder the closer it is, from LOUDEST_STEP next to the hero to QUIETEST_STEP at the edge', () => {
    expect(drakeStepVolume(0, 10)).toBeCloseTo(LOUDEST_STEP);
    expect(drakeStepVolume(10, 10)).toBeCloseTo(QUIETEST_STEP);
    for (let steps = 1; steps <= 10; steps++) {
      expect(drakeStepVolume(steps, 10)).toBeLessThan(drakeStepVolume(steps - 1, 10));
    }
  });

  it('comes from its side of the hero, never fully in one ear', () => {
    expect(drakeStepPan(5, 5)).toBe(0);
    expect(drakeStepPan(2, 5)).toBeLessThan(0);
    expect(drakeStepPan(8, 5)).toBeGreaterThan(0);
    expect(drakeStepPan(25, 5)).toBeCloseTo(MAX_PAN);
    expect(drakeStepPan(0, 25)).toBeCloseTo(-MAX_PAN);
  });
});

describe('visual sound cues (D11)', () => {
  const hero = { x: 200, y: 100 };

  it('put the mark between the hero and the hunter, CUE_DISTANCE_PX from the hero, pointing at the hunter', () => {
    const right = soundCuePlace(hero, { x: 400, y: 100 });
    expect(right).toEqual({ x: hero.x + CUE_DISTANCE_PX, y: 100, angle: 0 });
    const below = soundCuePlace(hero, { x: 200, y: 180 });
    expect(below?.x).toBeCloseTo(200);
    expect(below?.y).toBeCloseTo(100 + CUE_DISTANCE_PX);
    expect(below?.angle).toBeCloseTo(Math.PI / 2);
    const upLeft = soundCuePlace(hero, { x: 100, y: 0 });
    expect(upLeft?.angle).toBeCloseTo((-3 * Math.PI) / 4);
    // Always the same distance from the hero, however far the hunter.
    for (const hunter of [{ x: 210, y: 90 }, { x: 0, y: 270 }, { x: 480, y: 0 }]) {
      const mark = soundCuePlace(hero, hunter);
      expect(Math.hypot((mark?.x ?? 0) - hero.x, (mark?.y ?? 0) - hero.y)).toBeCloseTo(CUE_DISTANCE_PX);
    }
  });

  it('show no mark for a hunter on the hero (no direction to point)', () => {
    expect(soundCuePlace(hero, hero)).toBeNull();
  });

  it('sit inside the torch light, where a hunter is still fully drawn', () => {
    const torchAt = (px: number) => falloff(px, TORCH.radius) * TORCH.intensity + 0.03;
    expect(hunterVisibility([torchAt(CUE_DISTANCE_PX), 0, 0], 1)).toBe(1);
  });

  it('are as bright as the step is loud: full for the loudest step, fainter for a far one', () => {
    expect(soundCueAlpha(LOUDEST_STEP, 0)).toBe(1);
    expect(soundCueAlpha(drakeStepVolume(10, 10), 0)).toBeCloseTo(QUIETEST_STEP / LOUDEST_STEP);
    for (let steps = 1; steps <= 10; steps++) {
      expect(soundCueAlpha(drakeStepVolume(steps, 10), 0)).toBeLessThan(soundCueAlpha(drakeStepVolume(steps - 1, 10), 0));
    }
  });

  it('fade out over 0.6 s after the step', () => {
    expect(CUE_FADE_TICKS).toBe(36);
    expect(soundCueAlpha(LOUDEST_STEP, -1)).toBe(0);
    expect(soundCueAlpha(LOUDEST_STEP, 18)).toBeCloseTo(0.5);
    expect(soundCueAlpha(LOUDEST_STEP, 36)).toBe(0);
    expect(soundCueAlpha(LOUDEST_STEP, 500)).toBe(0);
  });
});
