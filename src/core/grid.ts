/**
 * The maze grid: tiles, positions and directions.
 * Plain TypeScript, no Phaser (architecture rule 1).
 */

export interface Point {
  readonly x: number;
  readonly y: number;
}

export type Direction = 'up' | 'right' | 'down' | 'left';

/**
 * The fixed order every search tries directions in. A fixed order means ties
 * (two equally short routes) always break the same way, which keeps runs
 * repeatable for the same seed and inputs.
 */
export const DIRECTIONS: readonly Direction[] = ['up', 'right', 'down', 'left'];

const OFFSETS: Record<Direction, Point> = {
  up: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
};

const OPPOSITES: Record<Direction, Direction> = { up: 'down', right: 'left', down: 'up', left: 'right' };

export function stepFrom(point: Point, direction: Direction): Point {
  const offset = OFFSETS[direction];
  return { x: point.x + offset.x, y: point.y + offset.y };
}

export function opposite(direction: Direction): Direction {
  return OPPOSITES[direction];
}

export function samePoint(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y;
}

export type Tile = 'wall' | 'floor' | 'start' | 'exit' | 'vent' | 'water';

/** How each character in a maze's text grid maps to a tile (CLAUDE.md, "Data formats"). */
const TILE_FOR_CHAR: Readonly<Record<string, Tile>> = {
  '#': 'wall',
  '.': 'floor',
  S: 'start',
  X: 'exit',
  V: 'vent',
  '~': 'water',
};

/** A rectangular grid of tiles, stored row by row: index = y × width + x. */
export interface Grid {
  readonly width: number;
  readonly height: number;
  readonly tiles: readonly Tile[];
}

/** Turns the text rows of a maze into a Grid. Throws if the rows are not a clean rectangle. */
export function parseGrid(rows: readonly string[]): Grid {
  const height = rows.length;
  const width = rows[0]?.length ?? 0;
  if (height === 0 || width === 0) {
    throw new Error('Grid is empty');
  }

  const tiles: Tile[] = [];
  rows.forEach((row, y) => {
    if (row.length !== width) {
      throw new Error(`Grid row ${y} has ${row.length} characters; row 0 has ${width}`);
    }
    for (let x = 0; x < width; x++) {
      const char = row.charAt(x);
      const tile = TILE_FOR_CHAR[char];
      if (!tile) {
        throw new Error(`Unknown grid character '${char}' at (${x}, ${y})`);
      }
      tiles.push(tile);
    }
  });

  return { width, height, tiles };
}

/**
 * Where a kind of enemy can move (its `movesOn` in data/enemies.json):
 * - 'land' hunters may use every open tile. The validator keeps water out of
 *   every cave whose hunters move on land, so in practice they never meet it.
 * - 'water' hunters only '~' tiles. (No enemy type uses it since the Cave Eel
 *   became amphibious, Milestone 3B; it stays a valid value.)
 * - 'amphibious' hunters (the Cave Eel) every open tile, like land hunters, but
 *   they are slower out of the water and keep near it (core/enemy.ts).
 */
export const TERRAINS = ['land', 'water', 'amphibious'] as const;
export type Terrain = (typeof TERRAINS)[number];

/** Can a hunter that moves on `terrain` stand on this tile? Walls block everyone. */
export function canStandOn(tile: Tile, terrain: Terrain): boolean {
  if (tile === 'wall') return false;
  return terrain !== 'water' || tile === 'water';
}

export function isInside(grid: Grid, point: Point): boolean {
  return point.x >= 0 && point.y >= 0 && point.x < grid.width && point.y < grid.height;
}

export function indexOf(grid: Grid, point: Point): number {
  return point.y * grid.width + point.x;
}

export function pointAt(grid: Grid, index: number): Point {
  return { x: index % grid.width, y: Math.floor(index / grid.width) };
}

/** The tile at a point. Anything outside the grid counts as wall. */
export function tileAt(grid: Grid, point: Point): Tile {
  if (!isInside(grid, point)) return 'wall';
  return grid.tiles[indexOf(grid, point)] ?? 'wall';
}

/** Every point holding the given tile, in reading order (left to right, top to bottom). */
export function findTiles(grid: Grid, tile: Tile): Point[] {
  const found: Point[] = [];
  grid.tiles.forEach((t, index) => {
    if (t === tile) found.push(pointAt(grid, index));
  });
  return found;
}

/** The up-to-4 neighbours of a point that are inside the grid, in DIRECTIONS order. */
export function neighbours(grid: Grid, point: Point): Point[] {
  return DIRECTIONS.map((direction) => stepFrom(point, direction)).filter((p) => isInside(grid, p));
}
