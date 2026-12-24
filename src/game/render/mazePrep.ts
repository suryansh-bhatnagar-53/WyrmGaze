import Phaser from 'phaser';
import { tileAt, type Grid, type Point } from '../../core/grid';
import { mazeLayerKey } from '../assets/manifest';
import { caveEmitters, createParticles, glowingWallTiles, type ParticleSystem } from '../particles';
import { slicedWork } from '../slicedWork';
import { TILE_SIZE } from '../display';
import { WALL_DISTANCE_RANGE, emptyWallDistances, fillWallDistanceRows, type WallDistances } from './light';
import { makeVignetteTexture } from './mazeLighting';

/**
 * What a lit maze needs that is slow to work out (createLitMaze() in mazeLighting.ts takes it). Made
 * from the maze's art, so only once its art has loaded.
 */
export interface PreparedLighting {
  /** "Is this tile a wall?", looked up in a mask (the lava light's rays ask it tens of thousands of times). */
  readonly isWall: (tileX: number, tileY: number) => boolean;
  /** The soft shadows' distance to the nearest wall, per pixel (light.ts), for the sprites' light. */
  readonly wallDistances: WallDistances;
  /** The same distances as a texture, for the shader (made and uploaded here). */
  readonly wallDistanceKey: string;
  /** The baked light layer's pixels (RGBA), for the sprites' light. */
  readonly bakedLight: Uint8ClampedArray;
}

export interface PreparedMaze {
  /** The art these were made from: manifest mazeArtId() for a maze, the demo's id for a card's demo. */
  readonly artId: string;
  /** Null with the Canvas renderer, which draws the maze unlit. */
  readonly lighting: PreparedLighting | null;
  /** The cave's particles, already prewarmed (particles.ts); null for the cards' demos and on Canvas. */
  readonly particles: ParticleSystem | null;
}

export interface MazePrep {
  readonly artId: string;
  /** True once everything is made. */
  readonly done: boolean;
  /** Works for about `budgetMs` (at least one small job; slicedWork.ts). True once done. */
  step(budgetMs: number): boolean;
  /** Does whatever is left at once and returns the result. */
  finish(): PreparedMaze;
  /** Frees the texture it made. Call when the maze (or the demo) that used it is gone. */
  destroy(): void;
}

export interface MazePrepOptions {
  /** Whose layers to read: the keys come from manifest mazeLayerKey(artId, layer). */
  readonly artId: string;
  readonly grid: Grid;
  /** A maze's particles: its cave (environment id) and the maze's seed. Left out for the cards' demos. */
  readonly particles?: { readonly environmentId: string; readonly seed: number };
}

/**
 * How long a frame may spend on the setup (the ladder, the intro, MazeScene's own fallback). The climb
 * itself takes about 1 ms a frame, so a frame stays well inside the 8 ms budget (section 8), and a
 * maze's setup is done in about 10–20 frames.
 */
export const MAZE_PREP_BUDGET_MS = 3;
/** Tile rows of the Forge's emissive art looked at per job, when finding its lava pits. */
const PIT_ROWS_PER_JOB = 4;
/** The distance texture is written in this many bands (about 28,000 pixels each for a maze). */
const TEXTURE_BANDS = 4;
/** Each prep's texture gets its own key, so a maze's and a demo's can never clash. */
let texturesMade = 0;

/**
 * Sets a lit maze up ahead of time, in small jobs (Milestone 5, phase 7). Done all at once as the maze
 * started, this made its first frame 45–55 ms long (measured in a visible tab: the distance field
 * 7–30 ms, its texture, reading two art layers, finding the Forge's pits, prewarming the particles).
 * Now the ladder runs it a few milliseconds a frame while the hero climbs (the intro does the same
 * for maze 1), and hands it to MazeScene, whose first frame then only makes game objects.
 *
 * The jobs, in order: the wall mask; the distance field, one tile row per job (about 0.5 ms each);
 * its texture in TEXTURE_BANDS bands, then the upload; the baked light's pixels; the vignette's
 * texture (once per game); for a maze, the Forge's lava pits a few rows at a time and the prewarmed
 * particles. Each job is a few milliseconds at most, so a frame that runs some never runs long.
 *
 * Call it only once the maze's art has loaded (it reads the light and emissive layers).
 */
export function startMazePrep(scene: Phaser.Scene, options: MazePrepOptions): MazePrep {
  const { artId, grid } = options;
  const lit = scene.renderer.type === Phaser.WEBGL;
  const textures = scene.textures;
  const wallDistanceKey = `wall-distance-${artId}-${(texturesMade += 1)}`;

  let wallMask = new Uint8Array(0);
  const isWall = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < grid.width && y < grid.height && wallMask[y * grid.width + x] === 1;
  let wallDistances: WallDistances = emptyWallDistances(0, 0);
  let texture: Phaser.Textures.CanvasTexture | null = null;
  let texels: ImageData | null = null;
  let bakedLight: Uint8ClampedArray = new Uint8ClampedArray(0);
  let emissive: Uint8ClampedArray | null = null;
  const pits: Point[] = [];
  let particles: ParticleSystem | null = null;

  const jobs: (() => void)[] = [];
  if (lit) {
    jobs.push(() => {
      wallMask = new Uint8Array(grid.width * grid.height);
      for (let y = 0; y < grid.height; y++) {
        for (let x = 0; x < grid.width; x++) wallMask[y * grid.width + x] = tileAt(grid, { x, y }) === 'wall' ? 1 : 0;
      }
      wallDistances = emptyWallDistances(grid.width, grid.height);
    });
    for (let row = 0; row < grid.height; row++) jobs.push(() => fillWallDistanceRows(wallDistances, isWall, row, row + 1));
    jobs.push(() => {
      if (textures.exists(wallDistanceKey)) textures.remove(wallDistanceKey);
      texture = textures.createCanvas(wallDistanceKey, wallDistances.width, wallDistances.height);
      if (!texture) throw new Error(`Could not make the ${wallDistanceKey} texture`);
      texels = texture.getContext().createImageData(wallDistances.width, wallDistances.height);
    });
    for (let band = 0; band < TEXTURE_BANDS; band++) {
      jobs.push(() => {
        if (texels) writeWallDistanceTexels(texels, wallDistances, band, TEXTURE_BANDS);
      });
    }
    jobs.push(() => {
      if (!texture || !texels) return;
      texture.getContext().putImageData(texels, 0, 0);
      texture.refresh();
      texels = null;
    });
    jobs.push(() => {
      bakedLight = readPixels(scene, mazeLayerKey(artId, 'light'));
    });
    // The vignette's texture is the same for every maze: made by the first setup of the game.
    jobs.push(() => makeVignetteTexture(scene));

    const cave = options.particles;
    if (cave) {
      const emitters = caveEmitters(cave.environmentId);
      // Only a cave whose particles rise from its lava pits (the Forge) needs its emissive art read.
      const fromPits = emitters.some((emitter) => emitter.from.some(([area]) => area === 'glowingWalls'));
      if (fromPits) {
        jobs.push(() => {
          emissive = readPixels(scene, mazeLayerKey(artId, 'emissive'));
        });
        for (let row = 0; row < grid.height; row += PIT_ROWS_PER_JOB) {
          jobs.push(() => {
            if (!emissive) return;
            const pixels = { width: grid.width * TILE_SIZE, height: grid.height * TILE_SIZE, channels: 4, data: emissive };
            pits.push(...glowingWallTiles(pixels, grid, row, row + PIT_ROWS_PER_JOB));
          });
        }
      }
      jobs.push(() => {
        emissive = null;
        particles = createParticles({ grid, emitters, glowingWalls: pits, seed: cave.seed });
      });
    }
  }

  const work = slicedWork(jobs);
  return {
    artId,
    get done(): boolean {
      return work.done;
    },
    step(budgetMs: number): boolean {
      return work.runFor(budgetMs);
    },
    finish(): PreparedMaze {
      work.finish();
      return {
        artId,
        lighting: lit ? { isWall, wallDistances, wallDistanceKey, bakedLight } : null,
        particles,
      };
    },
    destroy(): void {
      if (textures.exists(wallDistanceKey)) textures.remove(wallDistanceKey);
      texture = null;
    },
  };
}

/**
 * One band of the distance texture: one texel per maze pixel, the red channel holding
 * −WALL_DISTANCE_RANGE … +WALL_DISTANCE_RANGE as 0 … 255 (steps of 1/8 px). Every pixel centre is at
 * least 0.5 px from a tile's edge, so a wall pixel never rounds to an open one. Opaque, so the browser
 * keeps the red value exactly (it stores colours premultiplied by alpha).
 */
function writeWallDistanceTexels(texels: ImageData, field: WallDistances, band: number, bands: number): void {
  const count = field.values.length;
  const from = Math.floor((count * band) / bands);
  const to = Math.floor((count * (band + 1)) / bands);
  const data = texels.data;
  for (let index = from; index < to; index++) {
    const distance = field.values[index] ?? 0;
    data[index * 4] = Math.round((distance / WALL_DISTANCE_RANGE / 2 + 0.5) * 255);
    data[index * 4 + 3] = 255;
  }
}

/** A loaded texture's pixels, as RGBA bytes (the baked light; the Forge's emissive layer for its pits). */
export function readPixels(scene: Phaser.Scene, key: string): Uint8ClampedArray {
  const source = scene.textures.get(key).getSourceImage() as CanvasImageSource & { width: number; height: number };
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = source.height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return new Uint8ClampedArray(source.width * source.height * 4);
  context.drawImage(source, 0, 0);
  return context.getImageData(0, 0, source.width, source.height).data;
}
