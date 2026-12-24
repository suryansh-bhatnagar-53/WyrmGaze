/**
 * The lighting formula (ASSETS.md, "How the game lights a frame"), as plain functions.
 *
 * The maze itself is lit on the GPU, by the shader in mazeLighting.ts, which repeats these
 * functions in GLSL. They live here too because the CPU needs them as well (the lava light grid
 * and the light on sprites), and because plain functions can be unit-tested
 * (tests/game/light.test.ts). Change one, change the shader to match.
 *
 * Coordinates are maze pixels: (0, 0) is the maze's top-left corner, 1 px = 1 game pixel.
 * No Phaser here.
 */
import { clamp } from '../../core/math';

/** Pixels per tile: TILE_SIZE in display.ts, which imports Phaser and so can't be imported here. */
const TILE_SIZE = 16;

export type Rgb = readonly [number, number, number];

export interface PointLight {
  readonly color: Rgb;
  readonly radius: number;
  readonly intensity: number;
}

/** The hero's torch. */
export const TORCH: PointLight = { color: [1.0, 0.68, 0.36], radius: 96, intensity: 1.15 };
/** The torch is held in the hand: this far from the sprite's top-left corner (x mirrored when facing left). */
export const TORCH_HAND = { x: 12, y: 2, xFacingLeft: 4 } as const;
/** Light from lava, from every other lava tile (those with (x + y) even), at the tile's centre. */
export const LAVA_LIGHT: PointLight = { color: [1.0, 0.42, 0.12], radius: 60, intensity: 0.55 };
/** Every light fades as (1 − d / radius) ^ 1.6. */
export const FALLOFF_POWER = 1.6;

/** light.png stores value ÷ 2 (255 means 2.0), so it can hold light brighter than 1. */
export const BAKED_LIGHT_SCALE = 2;

/** Quantising: 7 levels per 1.0 of light, light clamped at 1.6. */
export const LIGHT_LEVELS = 7;
export const LIGHT_MAX = 1.6;

/** Sprites never get less light than this (the readability rule). */
export const SPRITE_MIN_LIGHT = 0.62;

/** A ray is checked at this many evenly spaced points, both ends included (as the art pipeline does). */
export const RAY_SAMPLES = 48;

/** (1 − d / radius) ^ 1.6, and 0 beyond the radius. */
export function falloff(distance: number, radius: number): number {
  const t = Math.max(0, 1 - distance / radius);
  return t ** FALLOFF_POWER;
}

/**
 * Can light travel from `from` to `to` without crossing a wall? Checks RAY_SAMPLES points on the
 * line. The tile of each end doesn't count, so a light lights the face of the wall it stands
 * next to, and a wall pixel is lit if the ray reaches its tile.
 */
export function rayIsClear(
  from: { readonly x: number; readonly y: number },
  to: { readonly x: number; readonly y: number },
  isWall: (tileX: number, tileY: number) => boolean,
): boolean {
  const fromX = Math.floor(from.x / TILE_SIZE);
  const fromY = Math.floor(from.y / TILE_SIZE);
  const toX = Math.floor(to.x / TILE_SIZE);
  const toY = Math.floor(to.y / TILE_SIZE);
  let lastX = Number.NaN;
  let lastY = Number.NaN;
  for (let i = 0; i < RAY_SAMPLES; i++) {
    const t = i / (RAY_SAMPLES - 1);
    const tileX = Math.floor((from.x + (to.x - from.x) * t) / TILE_SIZE);
    const tileY = Math.floor((from.y + (to.y - from.y) * t) / TILE_SIZE);
    // Samples are a pixel or so apart and a tile is 16 px, so most land in the tile the last one
    // did, which has been checked already: the same answer, far fewer wall lookups (phase 7).
    if (tileX === lastX && tileY === lastY) continue;
    lastX = tileX;
    lastY = tileY;
    if ((tileX === fromX && tileY === fromY) || (tileX === toX && tileY === toY)) continue;
    if (isWall(tileX, tileY)) return false;
  }
  return true;
}

/**
 * How strongly a light reaches a point: falloff × intensity, or 0 if a wall is in the way (a hard
 * shadow). The lava light uses this; the torch and the hunters' lights use softLightAt().
 */
export function lightAt(
  light: PointLight,
  lightAtPoint: { readonly x: number; readonly y: number },
  point: { readonly x: number; readonly y: number },
  isWall: (tileX: number, tileY: number) => boolean,
): number {
  const distance = Math.hypot(point.x - lightAtPoint.x, point.y - lightAtPoint.y);
  if (distance >= light.radius) return 0;
  if (!rayIsClear(lightAtPoint, point, isWall)) return 0;
  return falloff(distance, light.radius) * light.intensity;
}

// ---------------------------------------------------------------------------
// Soft wall shadows (Milestone 5, phase 6). A light is a small disc, LIGHT_SOURCE_RADIUS across, not
// a point. Seen from a lit pixel, the lines to the disc's edge make a cone: no width at the pixel,
// the disc's width at the light. Walking the ray from the light to the pixel, wherever a wall comes
// inside that cone, it hides part of the disc. How far each point on the ray is from the nearest wall
// comes from a distance field, made once per maze (wallDistanceField()), so a soft shadow takes the
// same RAY_SAMPLES as a hard one. Near the pixel the cone is thin, so a shadow starts sharp at the
// wall that casts it and softens with distance, as real shadows do.

/** The radius of a light's disc, in pixels: the size of a torch flame. */
export const LIGHT_SOURCE_RADIUS = 2;

/**
 * The distance field only needs to be right near walls (the cone is at most LIGHT_SOURCE_RADIUS
 * wide), so it stops at one tile: anything further from a wall counts as one tile away.
 */
export const WALL_DISTANCE_RANGE = TILE_SIZE;

/**
 * For every pixel of a maze, the distance from its centre to the nearest wall tile, in pixels:
 * positive on open tiles, negative inside walls (to the nearest open tile), clamped to
 * ±WALL_DISTANCE_RANGE. Outside the maze counts as wall.
 */
export interface WallDistances {
  readonly width: number;
  readonly height: number;
  /** Row by row, `width × height` values. */
  readonly values: Float32Array;
}

export function wallDistanceField(
  widthTiles: number,
  heightTiles: number,
  isWall: (tileX: number, tileY: number) => boolean,
): WallDistances {
  const field = emptyWallDistances(widthTiles, heightTiles);
  fillWallDistanceRows(field, isWall, 0, heightTiles);
  return field;
}

/** A field for a maze `widthTiles` × `heightTiles`, all zeros until fillWallDistanceRows() fills it. */
export function emptyWallDistances(widthTiles: number, heightTiles: number): WallDistances {
  const width = widthTiles * TILE_SIZE;
  const height = heightTiles * TILE_SIZE;
  return { width, height, values: new Float32Array(width * height) };
}

/**
 * Fills the field's pixels in the tile rows from `fromRow` up to (not including) `toRow`. A pixel's
 * distance depends only on the walls, so rows can be filled in several goes: the ladder fills one tile
 * row a frame while the hero climbs (render/mazePrep.ts), about 0.5 ms each, where the whole field at
 * once took 7–30 ms in the browser.
 */
export function fillWallDistanceRows(
  field: WallDistances,
  isWall: (tileX: number, tileY: number) => boolean,
  fromRow: number,
  toRow: number,
): void {
  const { width, values } = field;
  const widthTiles = field.width / TILE_SIZE;
  const heightTiles = field.height / TILE_SIZE;
  const wallAt = (x: number, y: number): boolean => x < 0 || y < 0 || x >= widthTiles || y >= heightTiles || isWall(x, y);
  for (let tileY = Math.max(0, fromRow); tileY < Math.min(heightTiles, toRow); tileY++) {
    for (let tileX = 0; tileX < widthTiles; tileX++) {
      const inWall = wallAt(tileX, tileY);
      // Anything within one tile of a pixel lies in the 3 × 3 tiles round its own, so only those of
      // the other kind matter (found once per tile: per pixel, the field took about 140 ms to build).
      const others: { left: number; top: number }[] = [];
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (wallAt(tileX + dx, tileY + dy) !== inWall) others.push({ left: (tileX + dx) * TILE_SIZE, top: (tileY + dy) * TILE_SIZE });
        }
      }
      for (let py = tileY * TILE_SIZE; py < (tileY + 1) * TILE_SIZE; py++) {
        for (let px = tileX * TILE_SIZE; px < (tileX + 1) * TILE_SIZE; px++) {
          const x = px + 0.5;
          const y = py + 0.5;
          let nearest = WALL_DISTANCE_RANGE;
          for (const { left, top } of others) {
            const outX = Math.max(left - x, 0, x - (left + TILE_SIZE));
            const outY = Math.max(top - y, 0, y - (top + TILE_SIZE));
            nearest = Math.min(nearest, Math.sqrt(outX * outX + outY * outY));
          }
          values[py * width + px] = inWall ? -nearest : nearest;
        }
      }
    }
  }
}

/** The field's value at a maze pixel (the pixel's own value: the shader reads it the same way). */
export function wallDistanceAt(field: WallDistances, x: number, y: number): number {
  const px = Math.floor(x);
  const py = Math.floor(y);
  if (px < 0 || py < 0 || px >= field.width || py >= field.height) return -WALL_DISTANCE_RANGE;
  return field.values[py * field.width + px] ?? -WALL_DISTANCE_RANGE;
}

/** GLSL's smoothstep(): 0 below edge0, 1 above edge1, a smooth S between. */
export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * How much of a light's disc a point sees, 0 to 1. The same RAY_SAMPLES points as rayIsClear(), and
 * the same rule that the tiles at both ends never block; at each other point, the cone's radius there
 * (the disc's at the light, none at the point) against the distance to the nearest wall. With a disc
 * of radius 0 it gives exactly rayIsClear()'s answer, 1 or 0 (tested).
 */
export function softRayVisibility(
  from: { readonly x: number; readonly y: number },
  to: { readonly x: number; readonly y: number },
  field: WallDistances,
  sourceRadius = LIGHT_SOURCE_RADIUS,
): number {
  const fromX = Math.floor(from.x / TILE_SIZE);
  const fromY = Math.floor(from.y / TILE_SIZE);
  const toX = Math.floor(to.x / TILE_SIZE);
  const toY = Math.floor(to.y / TILE_SIZE);
  let visible = 1;
  for (let i = 0; i < RAY_SAMPLES; i++) {
    const t = i / (RAY_SAMPLES - 1);
    const x = from.x + (to.x - from.x) * t;
    const y = from.y + (to.y - from.y) * t;
    const tileX = Math.floor(x / TILE_SIZE);
    const tileY = Math.floor(y / TILE_SIZE);
    if ((tileX === fromX && tileY === fromY) || (tileX === toX && tileY === toY)) continue;
    const cone = Math.max(sourceRadius * (1 - t), 0.001);
    visible = Math.min(visible, smoothstep(-cone, cone, wallDistanceAt(field, x, y)));
    if (visible <= 0) return 0;
  }
  return visible;
}

/** lightAt() with a soft shadow: falloff × intensity × how much of the light's disc the point sees. */
export function softLightAt(
  light: PointLight,
  lightAtPoint: { readonly x: number; readonly y: number },
  point: { readonly x: number; readonly y: number },
  field: WallDistances,
): number {
  const distance = Math.hypot(point.x - lightAtPoint.x, point.y - lightAtPoint.y);
  if (distance >= light.radius) return 0;
  return falloff(distance, light.radius) * light.intensity * softRayVisibility(lightAtPoint, point, field);
}

// ---------------------------------------------------------------------------
// The hunters' lights (ASSETS.md, "Enemy lights"; Milestone 5, phase 6): each hunter carries a small
// light, added like the torch (× receive, with soft shadows). They fade out with Lights Out's
// darkness, so its drakes stay hidden outside the torch light.

export interface CarriedLight {
  /** From the sprite's top-left corner, facing right (mirrored when it faces left, like the torch). */
  readonly offset: { readonly x: number; readonly y: number };
  readonly light: PointLight;
}

/** By the hunter's spriteKey (its frame in the actors atlas). */
export const ENEMY_LIGHTS: Readonly<Record<string, CarriedLight>> = {
  kobold: { offset: { x: 8, y: 1 }, light: { color: [1.0, 0.75, 0.4], radius: 44, intensity: 0.7 } },
  imp: { offset: { x: 8, y: 3 }, light: { color: [1.0, 0.5, 0.2], radius: 44, intensity: 0.7 } },
  golem: { offset: { x: 8, y: 6 }, light: { color: [0.4, 0.9, 1.0], radius: 34, intensity: 0.5 } },
  eel: { offset: { x: 12, y: 1 }, light: { color: [1.0, 0.9, 0.4], radius: 30, intensity: 0.55 } },
  spore: { offset: { x: 8, y: 5 }, light: { color: [0.4, 1.0, 0.85], radius: 28, intensity: 0.4 } },
  bat: { offset: { x: 8, y: 6 }, light: { color: [1.0, 0.2, 0.25], radius: 16, intensity: 0.3 } },
  rat: { offset: { x: 12, y: 7 }, light: { color: [1.0, 0.2, 0.2], radius: 14, intensity: 0.3 } },
  drake: { offset: { x: 8, y: 5 }, light: { color: [1.0, 0.8, 0.3], radius: 16, intensity: 0.25 } },
};

/** The most hunters a maze can hold (2 × the largest base, 3): the shader has room for this many lights. */
export const MAX_ENEMY_LIGHTS = 6;

/** A light where it is now, in maze pixels. */
export interface PlacedLight {
  readonly at: { readonly x: number; readonly y: number };
  readonly light: PointLight;
}

/** Where a hunter's light is, for a sprite whose top-left corner is at (x, y): mirrored when it faces left. */
export function carriedLightPosition(
  carried: CarriedLight,
  spriteX: number,
  spriteY: number,
  facingLeft: boolean,
): { x: number; y: number } {
  return { x: spriteX + (facingLeft ? TILE_SIZE - carried.offset.x : carried.offset.x), y: spriteY + carried.offset.y };
}

// ---------------------------------------------------------------------------
// The vignette (Milestone 5, phase 6): a subtle darkening towards the play area's corners, drawn as
// a black overlay with this alpha. Clear over the middle, then a smooth rise to VIGNETTE.strength at
// the corners (Phaser's own Vignette filter darkens from the very centre, which is too much here).

export const VIGNETTE = {
  /** The overlay's alpha in the corners. */
  strength: 0.22,
  /** Clear inside this share of the way from the centre to a corner (an ellipse with the area's shape). */
  inner: 0.55,
} as const;

/** The vignette's alpha at (x, y) in an area `width` × `height`: 0 in the middle, VIGNETTE.strength in the corners. */
export function vignetteAlpha(x: number, y: number, width: number, height: number): number {
  const across = (x - width / 2) / (width / 2);
  const down = (y - height / 2) / (height / 2);
  const fromCentre = Math.hypot(across, down) / Math.SQRT2;
  return VIGNETTE.strength * smoothstep(VIGNETTE.inner, 1, fromCentre);
}

/**
 * The standard 4 × 4 ordered-dither matrix ÷ 16, at a pixel: 0, 1/16, ... 15/16.
 * Built from the 2 × 2 one (0 2 / 3 1), the same way the shader does it, since GLSL ES 1.0 has
 * no constant arrays.
 */
export function bayer4(x: number, y: number): number {
  return (4 * bayer2(x, y) + bayer2(Math.floor(x / 2), Math.floor(y / 2))) / 16;
}

function bayer2(x: number, y: number): number {
  const a = mod(x, 2);
  const b = mod(y, 2);
  return 2 * Math.abs(a - b) + b;
}

/** One channel of light in, a stepped level out: floor(clamp(L, 0, 1.6) × 7 + dither) / 7. */
export function quantise(light: number, dither: number): number {
  return Math.floor(clamp(light, 0, LIGHT_MAX) * LIGHT_LEVELS + dither) / LIGHT_LEVELS;
}

/**
 * The tint for a sprite under `light`: stepped like the maze (rounded instead of dithered, since
 * a sprite gets one value), never below SPRITE_MIN_LIGHT, and at most 1, because a tint can only
 * darken.
 */
export function spriteTint(light: Rgb): Rgb {
  const channel = (value: number): number => clamp(quantise(value, 0.5), SPRITE_MIN_LIGHT, 1);
  return [channel(light[0]), channel(light[1]), channel(light[2])];
}

/** Where the torch is, for a hero sprite whose top-left corner is at (x, y). */
export function torchPosition(spriteX: number, spriteY: number, facingLeft: boolean): { x: number; y: number } {
  return { x: spriteX + (facingLeft ? TORCH_HAND.xFacingLeft : TORCH_HAND.x), y: spriteY + TORCH_HAND.y };
}

/** Lava lights only every other lava tile: "every other tile is enough" (the art pipeline's rule). */
export function isLavaLightTile(tileX: number, tileY: number): boolean {
  return (tileX + tileY) % 2 === 0;
}

// ---------------------------------------------------------------------------
// Lights Out (ASSETS.md): "ignore light.png and use a flat 0.03 ambient, keep the torch, and keep
// emissive pixels only within about 2 tiles of the exit". `darkness` fades it in: 0 is the maze as
// usual, 1 is fully dark (game/lightsOutTimeline.ts).

/** One channel of the baked light (already × BAKED_LIGHT_SCALE), faded towards a flat ambient. */
export function bakedLightInDarkness(baked: number, ambient: number, darkness: number): number {
  return baked + (ambient - baked) * darkness;
}

/**
 * How much of a pixel's glow is kept: all of it within `glowTiles` tiles of the exit (counted
 * across and down, so a square round it), fading to none elsewhere as the darkness comes in.
 */
export function glowKeptInDarkness(
  tileX: number,
  tileY: number,
  exit: { readonly x: number; readonly y: number },
  glowTiles: number,
  darkness: number,
): number {
  const nearExit = Math.max(Math.abs(tileX - exit.x), Math.abs(tileY - exit.y)) <= glowTiles;
  return nearExit ? 1 : 1 - darkness;
}

// ---------------------------------------------------------------------------
// Lava light, on the CPU: there can be a hundred lava lights, too many to add up per pixel on the
// GPU. Lava only ever grows, so each new lava tile's light is added once, to a grid of 4 × 4 px
// cells; the GPU then smooths between cell centres (LINEAR filtering).

export const LAVA_CELL_SIZE = 4;

export interface LavaLightGrid {
  /** Cells across and down. */
  readonly width: number;
  readonly height: number;
  /** Light strength per cell (row by row), before the lava colour. */
  readonly values: Float32Array;
}

export function createLavaLightGrid(widthPx: number, heightPx: number): LavaLightGrid {
  const width = Math.ceil(widthPx / LAVA_CELL_SIZE);
  const height = Math.ceil(heightPx / LAVA_CELL_SIZE);
  return { width, height, values: new Float32Array(width * height) };
}

/** How many cells a lava light reaches each way from its own cell. */
const LAVA_LIGHT_REACH = Math.ceil(LAVA_LIGHT.radius / LAVA_CELL_SIZE);

/** The grid's rows of cells one lava tile's light can reach: `from` up to (not including) `to`. */
export function lavaLightCellRows(grid: LavaLightGrid, tileY: number): { readonly from: number; readonly to: number } {
  const centreY = Math.floor((tileY * TILE_SIZE + TILE_SIZE / 2) / LAVA_CELL_SIZE);
  return { from: Math.max(0, centreY - LAVA_LIGHT_REACH), to: Math.min(grid.height, centreY + LAVA_LIGHT_REACH + 1) };
}

/**
 * Adds one new lava tile's light to the grid (call it once per tile, when the tile catches).
 * Only every other tile shines; walls block the light, as for the torch. `fromRow`..`toRow` (rows
 * of cells, `toRow` not included) adds only that part, so one light can be added a few rows at a
 * time over several frames (render/mazeLighting.ts); the whole range in any order gives the same grid.
 */
export function addLavaTileLight(
  grid: LavaLightGrid,
  tileX: number,
  tileY: number,
  isWall: (tileX: number, tileY: number) => boolean,
  fromRow = 0,
  toRow = grid.height,
): void {
  if (!isLavaLightTile(tileX, tileY)) return;
  const source = { x: tileX * TILE_SIZE + TILE_SIZE / 2, y: tileY * TILE_SIZE + TILE_SIZE / 2 };
  const reach = LAVA_LIGHT_REACH;
  const centreX = Math.floor(source.x / LAVA_CELL_SIZE);
  const rows = lavaLightCellRows(grid, tileY);
  for (let cellY = Math.max(rows.from, fromRow); cellY < Math.min(rows.to, toRow); cellY++) {
    for (let cellX = Math.max(0, centreX - reach); cellX <= Math.min(grid.width - 1, centreX + reach); cellX++) {
      const cell = { x: (cellX + 0.5) * LAVA_CELL_SIZE, y: (cellY + 0.5) * LAVA_CELL_SIZE };
      const index = cellY * grid.width + cellX;
      grid.values[index] = (grid.values[index] ?? 0) + lightAt(LAVA_LIGHT, source, cell, isWall);
    }
  }
}

/** The lava light at a maze pixel, from the nearest cell (the GPU blends neighbours; close enough for sprites). */
export function lavaLightAt(grid: LavaLightGrid, x: number, y: number): number {
  const cellX = clamp(Math.floor(x / LAVA_CELL_SIZE), 0, grid.width - 1);
  const cellY = clamp(Math.floor(y / LAVA_CELL_SIZE), 0, grid.height - 1);
  return grid.values[cellY * grid.width + cellX] ?? 0;
}

/** GLSL's mod(): never negative. */
function mod(value: number, by: number): number {
  return value - by * Math.floor(value / by);
}
