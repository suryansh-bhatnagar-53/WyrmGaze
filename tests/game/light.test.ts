// The lighting formula (src/game/render/light.ts). The maze shader repeats it in GLSL
// (src/game/render/mazeLighting.ts), so these tests pin down what both must do.
import { describe, expect, it } from 'vitest';
import { allEnemyTypes, allMazes } from '../../src/game/content';
import {
  ENEMY_LIGHTS,
  LAVA_LIGHT,
  MAX_ENEMY_LIGHTS,
  SPRITE_MIN_LIGHT,
  TORCH,
  VIGNETTE,
  WALL_DISTANCE_RANGE,
  addLavaTileLight,
  bakedLightInDarkness,
  bayer4,
  carriedLightPosition,
  createLavaLightGrid,
  emptyWallDistances,
  falloff,
  fillWallDistanceRows,
  glowKeptInDarkness,
  lavaLightAt,
  lavaLightCellRows,
  lightAt,
  quantise,
  rayIsClear,
  softLightAt,
  softRayVisibility,
  spriteTint,
  torchPosition,
  vignetteAlpha,
  wallDistanceAt,
  wallDistanceField,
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

  it('checking each tile once gives the same answers as checking every sample (phase 7)', () => {
    // The ray as it was before phase 7: every one of the 48 samples looked its tile up.
    const everySample = (from: { x: number; y: number }, to: { x: number; y: number }, wall: (x: number, y: number) => boolean): boolean => {
      const ends = [Math.floor(from.x / 16), Math.floor(from.y / 16), Math.floor(to.x / 16), Math.floor(to.y / 16)];
      for (let i = 0; i < 48; i++) {
        const t = i / 47;
        const x = Math.floor((from.x + (to.x - from.x) * t) / 16);
        const y = Math.floor((from.y + (to.y - from.y) * t) / 16);
        if ((x === ends[0] && y === ends[1]) || (x === ends[2] && y === ends[3])) continue;
        if (wall(x, y)) return false;
      }
      return true;
    };
    const maze = (x: number, y: number): boolean => (x * 3 + y * 5) % 7 < 2;
    let blocked = 0;
    for (let i = 0; i < 3000; i++) {
      const from = { x: (i * 37) % 464, y: (i * 53) % 240 };
      const to = { x: from.x + ((i * 71) % 121) - 60, y: from.y + ((i * 29) % 121) - 60 };
      const clear = everySample(from, to, maze);
      if (!clear) blocked += 1;
      expect(rayIsClear(from, to, maze), `${JSON.stringify(from)} → ${JSON.stringify(to)}`).toBe(clear);
    }
    // Both answers come up plenty of times.
    expect(blocked).toBeGreaterThan(300);
    expect(blocked).toBeLessThan(2700);
  });
});

describe('soft shadows (the light is a disc of LIGHT_SOURCE_RADIUS, not a point)', () => {
  const room = wallDistanceField(5, 3, isWall);

  it('the wall distances: positive in the open, negative inside walls, outside the maze counts as wall', () => {
    // The pixel (30, 24) has its centre 1.5 px left of the wall tile (2, 1), which starts at x 32.
    expect(wallDistanceAt(room, 30, 24)).toBeCloseTo(1.5, 5);
    // The wall tile's middle pixel: 7.5 px from the open tiles to its right and below.
    expect(wallDistanceAt(room, 40, 24)).toBeCloseTo(-7.5, 5);
    // The corner pixel (0, 0): 0.5 px from the edge of the maze.
    expect(wallDistanceAt(room, 0, 0)).toBeCloseTo(0.5, 5);
    expect(wallDistanceAt(room, -1, 5)).toBe(-WALL_DISTANCE_RANGE);
  });

  it('stop at one tile: anything further from a wall counts as one tile away', () => {
    const big = wallDistanceField(7, 7, () => false);
    expect(wallDistanceAt(big, 3 * 16 + 8, 3 * 16 + 8)).toBe(WALL_DISTANCE_RANGE);
  });

  it('filled a tile row at a time, in any order (as the ladder does), come out the same as all at once', () => {
    const maze = (x: number, y: number): boolean => (x * 3 + y * 5) % 7 < 2;
    const whole = wallDistanceField(9, 6, maze);
    const inRows = emptyWallDistances(9, 6);
    for (const row of [5, 0, 3, 1, 4, 2]) fillWallDistanceRows(inRows, maze, row, row + 1);
    expect(inRows.width).toBe(whole.width);
    expect(inRows.height).toBe(whole.height);
    expect(Array.from(inRows.values)).toEqual(Array.from(whole.values));
    // A range past the edges only fills the rows that exist.
    const clamped = emptyWallDistances(9, 6);
    fillWallDistanceRows(clamped, maze, -3, 99);
    expect(Array.from(clamped.values)).toEqual(Array.from(whole.values));
  });

  it('with a point light (radius 0) give exactly the hard shadow, 1 or 0', () => {
    const maze = (x: number, y: number): boolean => (x + 2 * y) % 5 === 0;
    const field = wallDistanceField(8, 6, maze);
    for (let i = 0; i < 400; i++) {
      const from = { x: (i * 37) % 128, y: (i * 53) % 96 };
      const to = { x: (i * 71 + 13) % 128, y: (i * 29 + 7) % 96 };
      expect(softRayVisibility(from, to, field, 0), `${JSON.stringify(from)} → ${JSON.stringify(to)}`).toBe(rayIsClear(from, to, maze) ? 1 : 0);
    }
  });

  it('a wall square in the way still hides the light; far from walls it is all there', () => {
    expect(softRayVisibility({ x: 24, y: 24 }, { x: 56, y: 24 }, room)).toBe(0);
    expect(softLightAt(TORCH, { x: 24, y: 24 }, { x: 56, y: 24 }, room)).toBe(0);
    expect(softRayVisibility({ x: 8, y: 8 }, { x: 72, y: 8 }, room)).toBe(1);
    expect(softLightAt(TORCH, { x: 24, y: 8 }, { x: 56, y: 8 }, room)).toBeCloseTo(falloff(32, TORCH.radius) * TORCH.intensity, 10);
  });

  it("have a penumbra: across a shadow's edge the light comes back gradually, not at once", () => {
    // A light just below-left of the wall (2, 1); down the room's right-hand column, the wall's
    // bottom-right corner (48, 32) casts the edge at about y 29. Close to the light, the wall cuts a
    // wide cone, so the edge is soft (a few pixels); with a point light it is one step.
    const light = { x: 28, y: 34 };
    const seen: number[] = [];
    for (let y = 0; y < 48; y++) seen.push(softRayVisibility(light, { x: 76, y }, room));
    expect(seen.filter((v) => v > 0.05 && v < 0.95).length).toBeGreaterThanOrEqual(3);
    expect(seen[0]).toBe(0);
    expect(seen[47]).toBe(1);
    seen.forEach((v, y) => expect(v, `y ${y}`).toBeGreaterThanOrEqual(seen[y - 1] ?? 0));
    const hard = seen.map((_, y) => softRayVisibility(light, { x: 76, y }, room, 0));
    expect(hard.every((v) => v === 0 || v === 1)).toBe(true);
  });
});

describe("the hunters' lights (ASSETS.md's table)", () => {
  it('every enemy type carries one, small and dimmer than the torch, held inside its sprite', () => {
    for (const type of allEnemyTypes()) {
      const carried = ENEMY_LIGHTS[type.spriteKey];
      expect(carried, type.spriteKey).toBeDefined();
      if (!carried) continue;
      expect(carried.light.radius).toBeGreaterThan(0);
      expect(carried.light.radius).toBeLessThan(TORCH.radius);
      expect(carried.light.intensity).toBeLessThan(TORCH.intensity);
      for (const value of [carried.offset.x, carried.offset.y]) expect(value >= 0 && value <= 16).toBe(true);
    }
    expect(ENEMY_LIGHTS.kobold).toEqual({ offset: { x: 8, y: 1 }, light: { color: [1.0, 0.75, 0.4], radius: 44, intensity: 0.7 } });
  });

  it('the shader has room for every hunter a maze can hold (2 × its base)', () => {
    expect(MAX_ENEMY_LIGHTS).toBe(Math.max(...allMazes().map((maze) => 2 * maze.baseEnemyCount)));
  });

  it('is mirrored with the sprite when it faces left, like the torch', () => {
    const eel = ENEMY_LIGHTS.eel;
    if (!eel) throw new Error('no eel light');
    expect(carriedLightPosition(eel, 32, 16, false)).toEqual({ x: 44, y: 17 });
    expect(carriedLightPosition(eel, 32, 16, true)).toEqual({ x: 36, y: 17 });
  });
});

describe('the vignette', () => {
  const [w, h] = [480, 240];
  it('is clear over the middle and VIGNETTE.strength in the corners', () => {
    expect(vignetteAlpha(w / 2, h / 2, w, h)).toBe(0);
    expect(vignetteAlpha(w * 0.7, h * 0.6, w, h)).toBe(0);
    for (const [x, y] of [
      [0, 0],
      [w, 0],
      [0, h],
      [w, h],
    ] as const) {
      expect(vignetteAlpha(x, y, w, h)).toBeCloseTo(VIGNETTE.strength, 10);
    }
  });

  it('is the same on all four sides and never darker than its corners', () => {
    for (let i = 0; i < 200; i++) {
      const x = (i * 37) % w;
      const y = (i * 53) % h;
      const alpha = vignetteAlpha(x, y, w, h);
      expect(vignetteAlpha(w - x, h - y, w, h)).toBeCloseTo(alpha, 10);
      expect(alpha).toBeLessThanOrEqual(VIGNETTE.strength);
    }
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

  it('can be added a few rows at a time, in any order, with the same result (phase 7)', () => {
    // A maze-sized grid (29 × 15 tiles) with walls scattered about, and a lava tile in the middle
    // (14, 8), open and shining, so walls cut its light off in places.
    const maze = (x: number, y: number): boolean => (x * 3 + y * 5) % 7 < 2;
    expect(maze(14, 8)).toBe(false);
    const whole = createLavaLightGrid(29 * 16, 15 * 16);
    addLavaTileLight(whole, 14, 8, maze);
    const rows = lavaLightCellRows(whole, 8);
    expect(rows).toEqual({ from: 19, to: 50 }); // 15 cells each way from its own row, 34
    const pieces = createLavaLightGrid(29 * 16, 15 * 16);
    const bands: number[] = [];
    for (let from = rows.from; from < rows.to; from += 4) bands.push(from);
    for (const from of bands.reverse()) addLavaTileLight(pieces, 14, 8, maze, from, from + 4);
    expect(Array.from(pieces.values)).toEqual(Array.from(whole.values));
    expect(whole.values.some((value) => value > 0)).toBe(true);
    expect(whole.values.some((value, index) => value === 0 && Math.abs(Math.floor(index / whole.width) - 34) < 10)).toBe(true);
  });

  it('keeps its rows inside the grid', () => {
    const grid = createLavaLightGrid(80, 48); // 20 × 12 cells
    expect(lavaLightCellRows(grid, 0)).toEqual({ from: 0, to: 12 });
    const pieces = createLavaLightGrid(80, 48);
    addLavaTileLight(pieces, 0, 0, () => false, -10, 3);
    addLavaTileLight(pieces, 0, 0, () => false, 3, 99);
    const whole = createLavaLightGrid(80, 48);
    addLavaTileLight(whole, 0, 0, () => false);
    expect(Array.from(pieces.values)).toEqual(Array.from(whole.values));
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
