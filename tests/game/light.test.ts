// The lighting formula (src/game/render/light.ts). The maze shader repeats it in GLSL
// (src/game/render/mazeLighting.ts), so these tests pin down what both must do.
import { describe, expect, it } from 'vitest';
import {
  LAVA_LIGHT,
  SPRITE_MIN_LIGHT,
  TORCH,
  addLavaTileLight,
  bakedLightInDarkness,
  bayer4,
  createLavaLightGrid,
  falloff,
  glowKeptInDarkness,
  lavaLightAt,
  lightAt,
  quantise,
  rayIsClear,
  spriteTint,
  torchPosition,
} from '../../src/game/render/light';

/** The art pipeline's matrix (tools/art/scene.py, BAYER), indexed [y][x]. */
const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

/** A 5 × 3 tile room with one wall in the middle: (2, 1). */
const isWall = (x: number, y: number): boolean => x === 2 && y === 1;

describe('falloff', () => {
  it('is 1 at the light, 0 at its radius and beyond, (1 − d/r)^1.6 between', () => {
    expect(falloff(0, 96)).toBe(1);
    expect(falloff(96, 96)).toBe(0);
    expect(falloff(200, 96)).toBe(0);
    expect(falloff(48, 96)).toBeCloseTo(0.5 ** 1.6, 10);
  });
});

describe('bayer4', () => {
  it("matches the standard 4 × 4 matrix ÷ 16 (the art pipeline's), repeating every 4 px", () => {
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) expect(bayer4(x, y) * 16, `(${x}, ${y})`).toBe(BAYER[y % 4]?.[x % 4]);
    }
  });
});

describe('quantise', () => {
  it('steps light into sevenths, with the dither deciding near a step', () => {
    expect(quantise(0, 0)).toBe(0);
    expect(quantise(1, 0)).toBe(1);
    expect(quantise(0.5, 0)).toBe(3 / 7); // 3.5 rounds down without dither
    expect(quantise(0.5, 0.5)).toBe(4 / 7); // and up with half
    expect(quantise(-1, 0.9)).toBe(0);
  });

  it('clamps light at 1.6', () => {
    expect(quantise(5, 0)).toBe(Math.floor(1.6 * 7) / 7);
  });
});

describe('rays and walls', () => {
  it('a wall between the light and the point blocks it', () => {
    // From the middle of tile (1, 1) to the middle of tile (3, 1), through the wall at (2, 1).
    expect(rayIsClear({ x: 24, y: 24 }, { x: 56, y: 24 }, isWall)).toBe(false);
    expect(lightAt(TORCH, { x: 24, y: 24 }, { x: 56, y: 24 }, isWall)).toBe(0);
  });

  it("a wall's own pixels are lit: the end tiles of a ray never block it", () => {
    expect(rayIsClear({ x: 24, y: 24 }, { x: 34, y: 24 }, isWall)).toBe(true); // into the wall tile
    expect(rayIsClear({ x: 34, y: 24 }, { x: 24, y: 24 }, isWall)).toBe(true); // a light standing in it
  });

  it('round the wall, light reaches as far as its radius', () => {
    const from = { x: 24, y: 8 };
    expect(rayIsClear(from, { x: 56, y: 8 }, isWall)).toBe(true);
    expect(lightAt(TORCH, from, { x: 56, y: 8 }, isWall)).toBeCloseTo(falloff(32, TORCH.radius) * TORCH.intensity, 10);
    expect(lightAt(TORCH, from, { x: 24 + 96, y: 8 }, isWall)).toBe(0);
  });
});

describe('sprite tint', () => {
  it('never drops below 0.62, never above 1, and steps in between', () => {
    expect(spriteTint([0, 0, 0])).toEqual([SPRITE_MIN_LIGHT, SPRITE_MIN_LIGHT, SPRITE_MIN_LIGHT]);
    expect(spriteTint([1.5, 1.5, 1.5])).toEqual([1, 1, 1]);
    expect(spriteTint([0.8, 0.8, 0.8])).toEqual([6 / 7, 6 / 7, 6 / 7]);
  });
});

describe('torch position', () => {
  it('is in the hand: 12 px in from the left, mirrored to 4 when facing left', () => {
    expect(torchPosition(32, 16, false)).toEqual({ x: 44, y: 18 });
    expect(torchPosition(32, 16, true)).toEqual({ x: 36, y: 18 });
  });
});

describe('lava light grid', () => {
  it('only every other lava tile shines, (x + y) even', () => {
    const grid = createLavaLightGrid(80, 48);
    addLavaTileLight(grid, 1, 0, () => false);
    expect(grid.values.every((value) => value === 0)).toBe(true);
    addLavaTileLight(grid, 0, 0, () => false);
    // The grid stores 32-bit floats, so compare to 6 decimal places.
    expect(lavaLightAt(grid, 8, 8)).toBeCloseTo(LAVA_LIGHT.intensity * falloff(Math.SQRT2 * 2, LAVA_LIGHT.radius), 6);
  });

  it('adds up, and walls block it', () => {
    const grid = createLavaLightGrid(80, 48);
    addLavaTileLight(grid, 1, 1, isWall);
    const behindTheWall = lavaLightAt(grid, 58, 26); // tile (3, 1)
    const open = lavaLightAt(grid, 26, 42); // tile (1, 2)
    expect(behindTheWall).toBe(0);
    expect(open).toBeGreaterThan(0);
    addLavaTileLight(grid, 0, 2, isWall);
    expect(lavaLightAt(grid, 26, 42)).toBeGreaterThan(open);
  });
});

describe('Lights Out (ASSETS.md: a flat 0.03 ambient, glow only within 2 tiles of the exit)', () => {
  it('changes nothing at darkness 0', () => {
    expect(bakedLightInDarkness(1.4, 0.03, 0)).toBe(1.4);
    expect(glowKeptInDarkness(0, 0, { x: 20, y: 10 }, 2, 0)).toBe(1);
  });

  it('replaces the baked light with the ambient at darkness 1, and fades between', () => {
    expect(bakedLightInDarkness(1.4, 0.03, 1)).toBeCloseTo(0.03, 10);
    expect(bakedLightInDarkness(0, 0.03, 1)).toBeCloseTo(0.03, 10);
    expect(bakedLightInDarkness(1, 0, 0.25)).toBeCloseTo(0.75, 10);
  });

  it('keeps the glow in a square of 2 tiles round the exit, and darkens the rest', () => {
    const exit = { x: 27, y: 13 };
    expect(glowKeptInDarkness(27, 13, exit, 2, 1)).toBe(1);
    expect(glowKeptInDarkness(25, 11, exit, 2, 1)).toBe(1);
    expect(glowKeptInDarkness(24, 13, exit, 2, 1)).toBe(0);
    expect(glowKeptInDarkness(27, 10, exit, 2, 1)).toBe(0);
    expect(glowKeptInDarkness(5, 5, exit, 2, 0.5)).toBe(0.5);
  });
});
