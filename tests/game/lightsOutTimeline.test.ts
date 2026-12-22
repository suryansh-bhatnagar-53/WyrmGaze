// Lights Out on screen and in the ears (src/game/lightsOutTimeline.ts): the fade, which hunters
// are drawn (Suryansh's D3: none outside the torch light), and how loud and from where a step is.
import { describe, expect, it } from 'vitest';
import {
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
