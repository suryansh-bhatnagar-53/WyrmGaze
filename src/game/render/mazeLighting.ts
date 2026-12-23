import Phaser from 'phaser';
import { tileAt, type Grid, type Point } from '../../core/grid';
import { mazeLayerKey } from '../assets/manifest';
import { TILE_SIZE } from '../display';
import {
  BAKED_LIGHT_SCALE,
  FALLOFF_POWER,
  LAVA_LIGHT,
  LIGHT_LEVELS,
  LIGHT_MAX,
  RAY_SAMPLES,
  TORCH,
  addLavaTileLight,
  bakedLightInDarkness,
  createLavaLightGrid,
  isLavaLightTile,
  lavaLightAt,
  lightAt,
  type LavaLightGrid,
  type Rgb,
} from './light';
import type { MazeLayout } from './mazeView';

/** Textures this module makes for each maze (one maze is on screen at a time, so the keys are reused). */
const WALLS_KEY = 'maze-walls';
const LAVA_LIGHT_KEY = 'maze-lava-light';

/**
 * Lava lights added per frame, at most. Each one costs about 0.7 ms of raycasts (measured in the
 * dev build on an Intel UHD laptop), and one ring of lava can bring 6 or more: all in one frame,
 * that was a 5 ms spike, enough to push a frame over the 8 ms budget. One per frame spreads the
 * work out. Lava spreads one ring every 400 ms (24 frames), so the light trails the lava by a few
 * frames at most, too little to see.
 */
const LAVA_LIGHTS_PER_FRAME = 1;

/**
 * Bloom on a maze's camera (MazeScene, and the cards' demos): anything brighter than 0.85 glows a
 * little (Phaser's built-in bloom, Phaser.Actions.AddEffectBloom; WebGL only).
 */
export const MAZE_BLOOM = { threshold: 0.85, blurRadius: 2, blendAmount: 0.6 } as const;

/** Lights Out's settings (challenges.json): the light left in the dark, and where the exit glows. */
export interface DarkMode {
  readonly exit: Point;
  readonly ambient: number;
  readonly exitGlowTiles: number;
}

export interface LitMaze {
  /** False on the Canvas renderer: drawn unlit, so it can't go dark either. */
  readonly lit: boolean;
  /** Where the hero's torch is, in maze pixels. Call every frame. */
  setTorch(at: Point): void;
  /**
   * Lights Out: 0 = the maze's own light, 1 = only the ambient, the torch, the lava, and glowing
   * pixels near the exit (light.ts, "Lights Out"). Ignored unless the maze was made with a DarkMode.
   */
  setDarkness(darkness: number): void;
  /** Tiles that just became lava: their light is queued, and update() adds it (lava only ever grows). */
  addLava(tiles: readonly Point[]): void;
  /** Adds queued lava light, LAVA_LIGHTS_PER_FRAME at a time. Call every frame. */
  update(): void;
  /** The light at a maze pixel, for tinting a sprite standing there ([1, 1, 1] when unlit). */
  lightAt(at: Point): Rgb;
  /** Frees the textures it made. Call when the maze ends. */
  destroy(): void;
}

/**
 * Draws a maze from its four art layers (tools/art/render_mazes.py).
 *
 * WebGL: one Shader game object covers the maze and lights every pixel by the formula in
 * light.ts (and ASSETS.md): baked light, plus the torch and the lava light where the receive
 * layer lets them in, quantised with a 4 × 4 dither, times the colours, then the glowing pixels
 * on top. One draw call; per frame only the torch position changes.
 *
 * Canvas (no shaders): the colours and the glowing pixels, unlit.
 *
 * `dark` (Lights Out only) lets setDarkness() fade the baked light to a flat ambient and the glow
 * to the exit's.
 *
 * Any size of maze: the size comes from the grid (16 px a tile), so the cards' 15 × 7 demos
 * (240 × 112) use the same shader as the 29 × 15 mazes (464 × 240).
 */
export function createLitMaze(
  scene: Phaser.Scene,
  mazeId: string,
  grid: Grid,
  layout: MazeLayout,
  dark: DarkMode | null = null,
): LitMaze {
  if (scene.renderer.type !== Phaser.WEBGL) return createUnlitMaze(scene, mazeId, layout);
  const widthPx = grid.width * TILE_SIZE;
  const heightPx = grid.height * TILE_SIZE;

  // Raycasts ask "is this tile a wall?" tens of thousands of times per lava light, so the answer is
  // looked up once per tile here (1 = wall), instead of building point objects on every call.
  const wallMask = new Uint8Array(grid.width * grid.height);
  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) wallMask[y * grid.width + x] = tileAt(grid, { x, y }) === 'wall' ? 1 : 0;
  }
  const isWall = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < grid.width && y < grid.height && wallMask[y * grid.width + x] === 1;
  const walls = makeWallTexture(scene, grid, isWall);
  const lavaGrid = createLavaLightGrid(widthPx, heightPx);
  const lavaTexture = makeTexture(scene, LAVA_LIGHT_KEY, lavaGrid.width, lavaGrid.height);
  // The lava light is stored per 4 px cell; LINEAR filtering blends the cells into a smooth glow.
  lavaTexture.setFilter(Phaser.Textures.FilterMode.LINEAR);
  writeLavaTexture(lavaTexture, lavaGrid);

  // The baked light on the CPU too, for the sprites' tint (read once: 464 × 240 for a maze).
  const bakedLight = readPixels(scene, mazeLayerKey(mazeId, 'light'));
  let torch: Point = { x: -1000, y: -1000 };
  let darkness = 0;
  const ambient = dark?.ambient ?? 0;
  // Lava tiles whose light hasn't been added yet, oldest first.
  const pendingLava: Point[] = [];

  const shader = scene.add
    .shader(
      {
        name: 'WyrmGazeLitMaze',
        fragmentSource: FRAGMENT_SHADER,
        initialUniforms: { uAlbedo: 0, uLight: 1, uEmissive: 2, uReceive: 3, uWalls: 4, uLava: 5 },
        // Runs before every draw: the torch moves, and in Lights Out the darkness fades in.
        setupUniforms: (setUniform: (name: string, value: unknown) => void) => {
          setUniform('uMazePixels', [widthPx, heightPx]);
          setUniform('uMazeTiles', [grid.width, grid.height]);
          setUniform('uTorch', [torch.x, torch.y]);
          setUniform('uDarkness', darkness);
          setUniform('uAmbient', ambient);
          setUniform('uExitTile', [dark?.exit.x ?? 0, dark?.exit.y ?? 0]);
          setUniform('uExitGlowTiles', dark?.exitGlowTiles ?? 0);
        },
      },
      layout.left,
      layout.top,
      widthPx,
      heightPx,
      [
        mazeLayerKey(mazeId, 'albedo'),
        mazeLayerKey(mazeId, 'light'),
        mazeLayerKey(mazeId, 'emissive'),
        mazeLayerKey(mazeId, 'receive'),
        WALLS_KEY,
        LAVA_LIGHT_KEY,
      ],
    )
    .setOrigin(0);

  return {
    lit: true,

    setTorch(at: Point): void {
      torch = at;
    },

    setDarkness(value: number): void {
      if (dark) darkness = value;
    },

    addLava(tiles: readonly Point[]): void {
      // Only every other lava tile shines, so only those are worth a place in the queue.
      for (const tile of tiles) if (isLavaLightTile(tile.x, tile.y)) pendingLava.push(tile);
    },

    update(): void {
      if (pendingLava.length === 0) return;
      for (const tile of pendingLava.splice(0, LAVA_LIGHTS_PER_FRAME)) {
        addLavaTileLight(lavaGrid, tile.x, tile.y, isWall);
      }
      writeLavaTexture(lavaTexture, lavaGrid);
    },

    // The same sum as the shader, at one point, without the receive layer: sprites stand on open
    // tiles, where it is 1.
    lightAt(at: Point): Rgb {
      const index = (Math.floor(at.y) * widthPx + Math.floor(at.x)) * 4;
      const torchLight = lightAt(TORCH, torch, at, isWall);
      const lavaLight = lavaLightAt(lavaGrid, at.x, at.y);
      const channel = (c: 0 | 1 | 2): number => {
        const baked = ((bakedLight[index + c] ?? 0) / 255) * BAKED_LIGHT_SCALE;
        return bakedLightInDarkness(baked, ambient, darkness) + torchLight * TORCH.color[c] + lavaLight * LAVA_LIGHT.color[c];
      };
      return [channel(0), channel(1), channel(2)];
    },

    destroy(): void {
      shader.destroy();
      walls.destroy();
      lavaTexture.destroy();
    },
  };
}

/** The Canvas renderer has no shaders: colours plus glowing pixels, no lighting. */
function createUnlitMaze(scene: Phaser.Scene, mazeId: string, layout: MazeLayout): LitMaze {
  const albedo = scene.add.image(layout.left, layout.top, mazeLayerKey(mazeId, 'albedo')).setOrigin(0);
  const glow = scene.add
    .image(layout.left, layout.top, mazeLayerKey(mazeId, 'emissive'))
    .setOrigin(0)
    .setBlendMode(Phaser.BlendModes.ADD);
  return {
    lit: false,
    setTorch: () => undefined,
    setDarkness: () => undefined,
    addLava: () => undefined,
    update: () => undefined,
    lightAt: () => [1, 1, 1],
    destroy(): void {
      albedo.destroy();
      glow.destroy();
    },
  };
}

/** One pixel per tile, white for a wall: the shader's raycast reads it. */
function makeWallTexture(
  scene: Phaser.Scene,
  grid: Grid,
  isWall: (x: number, y: number) => boolean,
): Phaser.Textures.CanvasTexture {
  const texture = makeTexture(scene, WALLS_KEY, grid.width, grid.height);
  const context = texture.getContext();
  context.fillStyle = '#000';
  context.fillRect(0, 0, grid.width, grid.height);
  context.fillStyle = '#fff';
  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) if (isWall(x, y)) context.fillRect(x, y, 1, 1);
  }
  texture.refresh();
  return texture;
}

function makeTexture(scene: Phaser.Scene, key: string, width: number, height: number): Phaser.Textures.CanvasTexture {
  // The previous maze's texture has the same key; it is removed when that maze ends, but be safe.
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const texture = scene.textures.createCanvas(key, width, height);
  if (!texture) throw new Error(`Could not make the ${key} texture`);
  return texture;
}

/** Stores light ÷ 2 in the red channel (like light.png), so values up to 2 fit in a byte. */
function writeLavaTexture(texture: Phaser.Textures.CanvasTexture, grid: LavaLightGrid): void {
  const context = texture.getContext();
  const image = context.createImageData(grid.width, grid.height);
  grid.values.forEach((value, index) => {
    image.data[index * 4] = Math.min(255, Math.round((value / BAKED_LIGHT_SCALE) * 255));
    // Opaque, so the browser keeps the red value exactly (it stores colours premultiplied by alpha).
    image.data[index * 4 + 3] = 255;
  });
  context.putImageData(image, 0, 0);
  texture.refresh();
}

/** A loaded texture's pixels, as RGBA bytes. */
function readPixels(scene: Phaser.Scene, key: string): Uint8ClampedArray {
  const source = scene.textures.get(key).getSourceImage() as CanvasImageSource & { width: number; height: number };
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = source.height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return new Uint8ClampedArray(source.width * source.height * 4);
  context.drawImage(source, 0, 0);
  return context.getImageData(0, 0, source.width, source.height).data;
}

/**
 * The maze's lighting, per pixel, in GLSL. The same steps as light.ts (keep them in step):
 *   L = light × 2 + (torch + lava light) × receive
 *   q = floor(clamp(L, 0, 1.6) × 7 + bayer4x4) / 7
 *   colour = max(albedo × q, emissive)
 * Lights Out (uDarkness above 0): light × 2 fades to the flat uAmbient (bakedLightInDarkness), and
 * the emissive fades out except near the exit (glowKeptInDarkness). At 0 both change nothing.
 * outTexCoord runs 0 to 1 across the maze with y = 0 at the bottom (WebGL's way), so the maze
 * pixel, counted from the top-left, flips y. The maze's size is two uniforms (uMazePixels,
 * uMazeTiles), so one shader draws any size of maze.
 */
const FRAGMENT_SHADER = `
#pragma phaserTemplate(shaderName)
// Pixel coordinates up to 464 need more than mediump's precision (16-bit on phones).
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

uniform sampler2D uAlbedo;
uniform sampler2D uLight;
uniform sampler2D uEmissive;
uniform sampler2D uReceive;
uniform sampler2D uWalls;
uniform sampler2D uLava;
uniform vec2 uTorch;
uniform float uDarkness;
uniform float uAmbient;
uniform vec2 uExitTile;
uniform float uExitGlowTiles;
uniform vec2 uMazePixels;
uniform vec2 uMazeTiles;
varying vec2 outTexCoord;

const float TILE = ${TILE_SIZE}.0;
const vec3 TORCH_COLOR = vec3(${TORCH.color.join(', ')});
const float TORCH_RADIUS = ${TORCH.radius.toFixed(1)};
const float TORCH_INTENSITY = ${TORCH.intensity.toFixed(2)};
const float FALLOFF_POWER = ${FALLOFF_POWER.toFixed(1)};
const vec3 LAVA_COLOR = vec3(${LAVA_LIGHT.color.join(', ')});
const float BAKED_LIGHT_SCALE = ${BAKED_LIGHT_SCALE.toFixed(1)};
const float LIGHT_LEVELS = ${LIGHT_LEVELS.toFixed(1)};
const float LIGHT_MAX = ${LIGHT_MAX.toFixed(1)};
const int RAY_SAMPLES = ${RAY_SAMPLES};

bool isWall(vec2 tile) {
  vec2 uv = vec2((tile.x + 0.5) / uMazeTiles.x, 1.0 - (tile.y + 0.5) / uMazeTiles.y);
  return texture2D(uWalls, uv).r > 0.5;
}

// light.ts rayIsClear(): the tiles at either end never block.
bool rayIsClear(vec2 from, vec2 to) {
  vec2 fromTile = floor(from / TILE);
  vec2 toTile = floor(to / TILE);
  for (int i = 0; i < RAY_SAMPLES; i++) {
    vec2 tile = floor(mix(from, to, float(i) / float(RAY_SAMPLES - 1)) / TILE);
    if (tile == fromTile || tile == toTile) continue;
    if (isWall(tile)) return false;
  }
  return true;
}

// light.ts bayer4(): the 4 x 4 ordered-dither matrix / 16, built from the 2 x 2 one.
float bayer2(vec2 p) {
  vec2 m = mod(p, 2.0);
  return 2.0 * abs(m.x - m.y) + m.y;
}
float bayer4(vec2 p) {
  return (4.0 * bayer2(p) + bayer2(floor(p / 2.0))) / 16.0;
}

void main() {
  vec2 uv = outTexCoord;
  vec2 pixel = floor(vec2(uv.x, 1.0 - uv.y) * uMazePixels);
  vec2 centre = pixel + 0.5;

  vec3 added = texture2D(uLava, uv).r * BAKED_LIGHT_SCALE * LAVA_COLOR;
  float distanceToTorch = distance(centre, uTorch);
  if (distanceToTorch < TORCH_RADIUS && rayIsClear(uTorch, centre)) {
    added += pow(1.0 - distanceToTorch / TORCH_RADIUS, FALLOFF_POWER) * TORCH_INTENSITY * TORCH_COLOR;
  }
  vec3 baked = mix(texture2D(uLight, uv).rgb * BAKED_LIGHT_SCALE, vec3(uAmbient), uDarkness);
  vec3 light = baked + added * texture2D(uReceive, uv).r;

  // light.ts glowKeptInDarkness(): all of the glow near the exit, the rest fades with the dark.
  vec2 fromExit = abs(floor(pixel / TILE) - uExitTile);
  float glowKept = max(fromExit.x, fromExit.y) <= uExitGlowTiles ? 1.0 : 1.0 - uDarkness;

  vec3 level = floor(clamp(light, 0.0, LIGHT_MAX) * LIGHT_LEVELS + bayer4(pixel)) / LIGHT_LEVELS;
  vec3 colour = max(texture2D(uAlbedo, uv).rgb * level, texture2D(uEmissive, uv).rgb * glowKept);
  gl_FragColor = vec4(colour, 1.0);
}
`;
