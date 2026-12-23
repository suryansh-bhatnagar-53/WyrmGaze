/**
 * Lights Out on screen and in the ears, as pure functions (no Phaser, unit-tested in
 * tests/game/lightsOutTimeline.test.ts). render/lightsOutView.ts draws and plays them.
 *
 * - The maze appears lit, then its light fades out over 0.5 s from 0.3 s, so the player sees the
 *   change happen (and hears it: `lights_out` as the fade starts).
 * - Suryansh's D3 (option A): a hunter outside the torch light isn't drawn at all. Hunters fade
 *   with the light where they stand rather than pop, and a hunter in full light is fully drawn.
 * - Each step of a hunter the hero can hear (core/trials/lightsOut.ts huntersInEarshot) is louder
 *   the fewer BFS steps away it is, and panned towards its side of the hero.
 */
import { clamp } from '../core/math';
import { msToTicks } from '../core/tuning';
import type { Rgb } from './render/light';

export const LIGHTS_OUT_FADE_START_TICK = msToTicks(300);
export const LIGHTS_OUT_FADE_TICKS = msToTicks(500);

/** How dark the maze is at this tick: 0 = its own light, 1 = only the torch, lava and exit glow. */
export function lightsOutDarkness(elapsedTicks: number): number {
  return clamp((elapsedTicks - LIGHTS_OUT_FADE_START_TICK) / LIGHTS_OUT_FADE_TICKS, 0, 1);
}

/** The `lights_out` sound plays in the tick the fade starts. */
export function lightsGoOutOn(elapsedTicks: number): boolean {
  return elapsedTicks === LIGHTS_OUT_FADE_START_TICK;
}

/**
 * Below this light a hunter is hidden; from SEEN_FROM it is fully drawn. The light is the
 * brightest channel of what the torch, the lava and the 0.03 ambient give at the hunter
 * (render/mazeLighting.ts lightAt). With the torch alone that is fully drawn up to about 69 px
 * (4.3 tiles) from the torch on a clear line, and hidden from about 86 px (5.4 tiles): about where
 * the floor fades into the ambient's dither. Round a corner the torch gives nothing at all.
 */
export const HIDDEN_BELOW = 0.06;
export const SEEN_FROM = 0.18;

/** How much of a hunter is drawn, 0 to 1, in this light, at this darkness (lightsOutDarkness). */
export function hunterVisibility(light: Rgb, darkness: number): number {
  const brightest = Math.max(light[0], light[1], light[2]);
  const seen = clamp((brightest - HIDDEN_BELOW) / (SEEN_FROM - HIDDEN_BELOW), 0, 1);
  // While the lights are still fading, the hidden hunters fade with them.
  return 1 - darkness * (1 - seen);
}

/** A hunter's step right next to the hero, and the faintest one that is still heard. */
export const LOUDEST_STEP = 0.8;
export const QUIETEST_STEP = 0.15;

/** The volume of a heard step `steps` BFS steps away (0 … maxSteps): louder the closer. */
export function drakeStepVolume(steps: number, maxSteps: number): number {
  const near = 1 - clamp(steps / maxSteps, 0, 1);
  return QUIETEST_STEP + (LOUDEST_STEP - QUIETEST_STEP) * near;
}

/**
 * Pan, from the hunter's side of the hero: −1 left … 1 right. Full at PAN_FULL_TILES across, and
 * never quite all in one ear (MAX_PAN), which sounds odd on headphones.
 */
export const PAN_FULL_TILES = 6;
export const MAX_PAN = 0.7;

export function drakeStepPan(hunterX: number, heroX: number): number {
  return clamp((hunterX - heroX) / PAN_FULL_TILES, -1, 1) * MAX_PAN;
}

/**
 * Visual sound cues (Options → Accessibility, D11): each heard step also shows a soft mark at the edge
 * of the torch light, pointing to the hunter. Same rule as the sound (the nearest 2 within 10 BFS
 * steps; render/lightsOutView.ts), as bright as the step is loud, fading out after the step.
 */
/** How far from the hero the mark sits, in pixels: just inside where hunters are still fully drawn (69 px). */
export const CUE_DISTANCE_PX = 60;
export const CUE_FADE_TICKS = msToTicks(600);

/** Where a hunter's mark goes, and the angle it points (radians, 0 = right); null when they share a spot. */
export function soundCuePlace(
  hero: { readonly x: number; readonly y: number },
  hunter: { readonly x: number; readonly y: number },
): { readonly x: number; readonly y: number; readonly angle: number } | null {
  const dx = hunter.x - hero.x;
  const dy = hunter.y - hero.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return null;
  return { x: hero.x + (dx / length) * CUE_DISTANCE_PX, y: hero.y + (dy / length) * CUE_DISTANCE_PX, angle: Math.atan2(dy, dx) };
}

/** A mark's strength, 0 to 1: the step's volume as a share of the loudest, fading over 0.6 s after the step. */
export function soundCueAlpha(volume: number, ticksSinceStep: number): number {
  if (ticksSinceStep < 0) return 0;
  const fade = Math.max(0, 1 - ticksSinceStep / CUE_FADE_TICKS);
  return clamp(volume / LOUDEST_STEP, 0, 1) * fade;
}
