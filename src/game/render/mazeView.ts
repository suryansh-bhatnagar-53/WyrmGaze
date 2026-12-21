import type Phaser from 'phaser';
import { pointAt, tileAt, type Grid, type Point } from '../../core/grid';
import type { Lava } from '../../core/lava';
import type { Environment, Maze } from '../../core/maze';
import { isInSafeZone } from '../../core/mazeSim';
import { GAME_HEIGHT, GAME_WIDTH, HUD_HEIGHT, TILE_SIZE } from '../display';

/** Where the maze sits on screen: its top-left corner, in game pixels. */
export interface MazeLayout {
  readonly left: number;
  readonly top: number;
}

/** Centres a maze in the area below the HUD (the largest, 29×15, fills it). */
export function layoutFor(grid: Grid): MazeLayout {
  return {
    left: Math.floor((GAME_WIDTH - grid.width * TILE_SIZE) / 2),
    top: HUD_HEIGHT + Math.floor((GAME_HEIGHT - HUD_HEIGHT - grid.height * TILE_SIZE) / 2),
  };
}

/** Screen position of the centre of a tile. Fractions work too (for movers between tiles). */
export function tileCenter(layout: MazeLayout, point: Point): Point {
  return {
    x: layout.left + point.x * TILE_SIZE + TILE_SIZE / 2,
    y: layout.top + point.y * TILE_SIZE + TILE_SIZE / 2,
  };
}

/** '#33402b' -> 0x33402b */
export function colorFromHex(hex: string): number {
  return Number.parseInt(hex.replace('#', ''), 16);
}

/** Blends two colours: t = 0 gives a, t = 1 gives b. */
function mix(a: number, b: number, t: number): number {
  const channel = (shift: number): number =>
    Math.round(((a >> shift) & 0xff) * (1 - t) + ((b >> shift) & 0xff) * t) << shift;
  return channel(16) | channel(8) | channel(0);
}

const LAVA_COLOR = 0xc8401a;
const LAVA_GLOW = 0xff8a2a;
const VENT_COLOR = 0x5a1f14;
/** Placeholder water ('~'): deep blue with a lighter ripple line, so it reads apart from floor and lava. */
const WATER_COLOR = 0x1d4a66;
const WATER_RIPPLE = 0x3f86a8;

export interface MazeView {
  /** Redraws the lava layer from the current lava state. */
  drawLava(lava: Lava): void;
}

/**
 * Draws the maze with placeholder blocks in the cave's palette. The tiles
 * never change, so they are drawn once into one Graphics object; lava gets
 * its own layer on top, redrawn whenever it spreads.
 */
export function createMazeView(scene: Phaser.Scene, maze: Maze, environment: Environment, layout: MazeLayout): MazeView {
  const wall = colorFromHex(environment.palette.wall);
  const floor = colorFromHex(environment.palette.floor);
  const accent = colorFromHex(environment.palette.accent);
  // The safe zone is tinted slightly so players can learn where hunters can't follow.
  const safeFloor = mix(floor, accent, 0.18);

  const tiles = scene.add.graphics();
  const fillTile = (point: Point, color: number, inset = 0): void => {
    tiles.fillStyle(color);
    tiles.fillRect(
      layout.left + point.x * TILE_SIZE + inset,
      layout.top + point.y * TILE_SIZE + inset,
      TILE_SIZE - 2 * inset,
      TILE_SIZE - 2 * inset,
    );
  };

  maze.grid.tiles.forEach((tile, index) => {
    const point = pointAt(maze.grid, index);
    if (tile === 'wall') {
      fillTile(point, wall);
      return;
    }
    if (tile === 'water') {
      fillTile(point, WATER_COLOR);
      tiles.fillStyle(WATER_RIPPLE);
      tiles.fillRect(layout.left + point.x * TILE_SIZE + 3, layout.top + point.y * TILE_SIZE + 7, TILE_SIZE - 6, 2);
      return;
    }
    fillTile(point, isInSafeZone(maze, point) ? safeFloor : floor);
    if (tile === 'exit') {
      fillTile(point, accent, 2);
      fillTile(point, floor, 5);
    } else if (tile === 'start') {
      fillTile(point, mix(safeFloor, accent, 0.35), 4);
    } else if (tile === 'vent') {
      fillTile(point, VENT_COLOR, 3);
      fillTile(point, mix(VENT_COLOR, LAVA_COLOR, 0.5), 6);
    }
  });

  // Walls get a thin lighter top edge where floor is below, so corridors read as depth.
  maze.grid.tiles.forEach((tile, index) => {
    const point = pointAt(maze.grid, index);
    if (tile !== 'wall' || tileAt(maze.grid, { x: point.x, y: point.y + 1 }) === 'wall') return;
    tiles.fillStyle(mix(wall, accent, 0.25));
    tiles.fillRect(layout.left + point.x * TILE_SIZE, layout.top + (point.y + 1) * TILE_SIZE - 2, TILE_SIZE, 2);
  });

  const lavaLayer = scene.add.graphics();
  // A slow flicker so lava reads as alive even in placeholder art.
  scene.tweens.add({ targets: lavaLayer, alpha: 0.8, duration: 350, yoyo: true, repeat: -1 });

  return {
    drawLava(lava: Lava): void {
      lavaLayer.clear();
      lava.tiles.forEach((isLit, index) => {
        if (!isLit) return;
        const point = pointAt(maze.grid, index);
        const x = layout.left + point.x * TILE_SIZE;
        const y = layout.top + point.y * TILE_SIZE;
        lavaLayer.fillStyle(LAVA_COLOR);
        lavaLayer.fillRect(x, y, TILE_SIZE, TILE_SIZE);
        lavaLayer.fillStyle(LAVA_GLOW);
        lavaLayer.fillRect(x + 4, y + 4, TILE_SIZE - 8, TILE_SIZE - 8);
      });
    },
  };
}
