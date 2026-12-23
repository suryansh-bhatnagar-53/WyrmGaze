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
  LIGHT_SOURCE_RADIUS,
  MAX_ENEMY_LIGHTS,
  RAY_SAMPLES,
  TORCH,
  WALL_DISTANCE_RANGE,
  addLavaTileLight,
  bakedLightInDarkness,
  createLavaLightGrid,
  glowKeptInDarkness,
  isLavaLightTile,
  lavaLightAt,
  softLightAt,
  vignetteAlpha,
  wallDistanceField,
  type LavaLightGrid,
  type PlacedLight,
  type Rgb,
  type WallDistances,
} from './light';
import type { MazeLayout } from './mazeView';

/** Textures this module makes for each maze (one maze is on screen at a time, so the keys are reused). */
const WALL_DISTANCE_KEY = 'maze-wall-distance';
const LAVA_LIGHT_KEY = 'maze-lava-light';
/** The vignette is the same for every maze (the play area's size), so it is made once per game. */
const VIGNETTE_KEY = 'maze-vignette';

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
   * The hunters' lights where they are now (ActorView.enemyLights()), at most MAX_ENEMY_LIGHTS. Call
   * every frame. They fade out with Lights Out's darkness.
   */
  setEnemyLights(lights: readonly PlacedLight[]): void;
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
  /** How much glow shows at a maze pixel: 1, except where Lights Out's darkness puts it out (the particles'). */
  glowAt(at: Point): number;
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
  // The soft shadows' distance to the nearest wall, per pixel: on the CPU for the sprites' light, and
  // as a texture for the shader (once, as the maze starts: 13–17 ms in Node on the test laptop).
  const wallDistances = wallDistanceField(grid.width, grid.height, isWall);
  const wallDistanceTexture = makeWallDistanceTexture(scene, wallDistances);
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
  // The hunters' lights, as the shader takes them: x, y, radius, intensity (radius 0 = no light) and
  // the colour. Filled every frame by setEnemyLights().
  let enemyLights: readonly PlacedLight[] = [];
  const enemyLightData = new Float32Array(MAX_ENEMY_LIGHTS * 4);
  const enemyColorData = new Float32Array(MAX_ENEMY_LIGHTS * 3);
  /** Lights Out's darkness puts the hunters' lights out with the baked light. */
  const enemyLightShare = (): number => 1 - darkness;

  const shader = scene.add
    .shader(
      {
        name: 'WyrmGazeLitMaze',
        fragmentSource: FRAGMENT_SHADER,
        initialUniforms: { uAlbedo: 0, uLight: 1, uEmissive: 2, uReceive: 3, uWallDistance: 4, uLava: 5 },
        // Runs before every draw: the torch and the hunters move, and in Lights Out the darkness fades in.
        setupUniforms: (setUniform: (name: string, value: unknown) => void) => {
          setUniform('uMazePixels', [widthPx, heightPx]);
          setUniform('uTorch', [torch.x, torch.y]);
          setUniform('uDarkness', darkness);
          setUniform('uAmbient', ambient);
          setUniform('uExitTile', [dark?.exit.x ?? 0, dark?.exit.y ?? 0]);
          setUniform('uExitGlowTiles', dark?.exitGlowTiles ?? 0);
          // WebGL names a uniform array after its first element.
          setUniform('uEnemyLight[0]', enemyLightData);
          setUniform('uEnemyColor[0]', enemyColorData);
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
        WALL_DISTANCE_KEY,
        LAVA_LIGHT_KEY,
      ],
    )
    .setOrigin(0);

  return {
    lit: true,

    setTorch(at: Point): void {
      torch = at;
    },

    setEnemyLights(lights: readonly PlacedLight[]): void {
      enemyLights = lights.slice(0, MAX_ENEMY_LIGHTS);
      const share = enemyLightShare();
      enemyLightData.fill(0);
      enemyColorData.fill(0);
      enemyLights.forEach(({ at, light }, i) => {
        enemyLightData.set([at.x, at.y, share > 0 ? light.radius : 0, light.intensity * share], i * 4);
        enemyColorData.set(light.color, i * 3);
      });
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
      const torchLight = softLightAt(TORCH, torch, at, wallDistances);
      const lavaLight = lavaLightAt(lavaGrid, at.x, at.y);
      const light: [number, number, number] = [0, 1, 2].map((c) => {
        const baked = ((bakedLight[index + c] ?? 0) / 255) * BAKED_LIGHT_SCALE;
        return bakedLightInDarkness(baked, ambient, darkness) + torchLight * (TORCH.color[c] ?? 0) + lavaLight * (LAVA_LIGHT.color[c] ?? 0);
      }) as [number, number, number];
      const share = enemyLightShare();
      if (share > 0) {
        for (const enemy of enemyLights) {
          const strength = softLightAt(enemy.light, enemy.at, at, wallDistances) * share;
          if (strength <= 0) continue;
          for (let c = 0; c < 3; c++) light[c] = (light[c] ?? 0) + strength * (enemy.light.color[c] ?? 0);
        }
      }
      return light;
    },

    glowAt(at: Point): number {
      if (!dark) return 1;
      return glowKeptInDarkness(Math.floor(at.x / TILE_SIZE), Math.floor(at.y / TILE_SIZE), dark.exit, dark.exitGlowTiles, darkness);
    },

    destroy(): void {
      shader.destroy();
      wallDistanceTexture.destroy();
      lavaTexture.destroy();
    },
  };
}

/**
 * The vignette (light.ts vignetteAlpha()): a black overlay over the play area, clear in the middle and
 * darker towards the corners. Drawn above the maze, the actors and the particles, below the trials'
 * overlays. Its texture is made once (the play area never changes size).
 */
export function addVignette(
  scene: Phaser.Scene,
  area: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  depth: number,
): Phaser.GameObjects.Image {
  if (!scene.textures.exists(VIGNETTE_KEY)) {
    const texture = scene.textures.createCanvas(VIGNETTE_KEY, area.width, area.height);
    if (texture) {
      const context = texture.getContext();
      const image = context.createImageData(area.width, area.height);
      for (let y = 0; y < area.height; y++) {
        for (let x = 0; x < area.width; x++) {
          image.data[(y * area.width + x) * 4 + 3] = Math.round(vignetteAlpha(x + 0.5, y + 0.5, area.width, area.height) * 255);
        }
      }
      context.putImageData(image, 0, 0);
      texture.refresh();
    }
  }
  return scene.add.image(area.x, area.y, VIGNETTE_KEY).setOrigin(0).setDepth(depth);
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
    setEnemyLights: () => undefined,
    setDarkness: () => undefined,
    addLava: () => undefined,
    update: () => undefined,
    lightAt: () => [1, 1, 1],
    glowAt: () => 1,
    destroy(): void {
      albedo.destroy();
      glow.destroy();
    },
  };
}

/**
 * The wall distances, one texel per maze pixel, for the shader's soft rays: the red channel holds
 * −WALL_DISTANCE_RANGE … +WALL_DISTANCE_RANGE as 0 … 255 (steps of 1/8 px). Every pixel centre is at
 * least 0.5 px from a tile's edge, so a wall pixel never rounds to an open one.
 */
function makeWallDistanceTexture(scene: Phaser.Scene, field: WallDistances): Phaser.Textures.CanvasTexture {
  const texture = makeTexture(scene, WALL_DISTANCE_KEY, field.width, field.height);
  const context = texture.getContext();
  const image = context.createImageData(field.width, field.height);
  field.values.forEach((distance, index) => {
    image.data[index * 4] = Math.round((distance / WALL_DISTANCE_RANGE / 2 + 0.5) * 255);
    // Opaque, so the browser keeps the red value exactly (see writeLavaTexture()).
    image.data[index * 4 + 3] = 255;
  });
  context.putImageData(image, 0, 0);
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

/** A loaded texture's pixels, as RGBA bytes (the baked light here; the Forge's emissive layer for its particles). */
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

/**
 * The maze's lighting, per pixel, in GLSL. The same steps as light.ts (keep them in step):
 *   L = light × 2 + (torch + hunters' lights + lava light) × receive
 *   q = floor(clamp(L, 0, 1.6) × 7 + bayer4x4) / 7
 *   colour = max(albedo × q, emissive)
 * The torch and the hunters' lights cast soft shadows (light.ts softRayVisibility(), reading the wall
 * distances from uWallDistance); the lava light comes from the CPU's grid (hard shadows, smoothed by
 * its 4 px cells). Lights Out (uDarkness above 0): light × 2 fades to the flat uAmbient
 * (bakedLightInDarkness), and the emissive fades out except near the exit (glowKeptInDarkness); the
 * hunters' lights arrive already faded (setEnemyLights()). At 0 nothing changes.
 * outTexCoord runs 0 to 1 across the maze with y = 0 at the bottom (WebGL's way), so the maze
 * pixel, counted from the top-left, flips y. The maze's size is a uniform (uMazePixels), so one
 * shader draws any size of maze.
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
uniform sampler2D uWallDistance;
uniform sampler2D uLava;
uniform vec2 uTorch;
uniform float uDarkness;
uniform float uAmbient;
uniform vec2 uExitTile;
uniform float uExitGlowTiles;
uniform vec2 uMazePixels;
// The hunters' lights: x, y, radius (0 = none), intensity; and their colours.
uniform vec4 uEnemyLight[${MAX_ENEMY_LIGHTS}];
uniform vec3 uEnemyColor[${MAX_ENEMY_LIGHTS}];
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
const float LIGHT_SOURCE_RADIUS = ${LIGHT_SOURCE_RADIUS.toFixed(1)};
const float WALL_DISTANCE_RANGE = ${WALL_DISTANCE_RANGE.toFixed(1)};
const int MAX_ENEMY_LIGHTS = ${MAX_ENEMY_LIGHTS};

// light.ts wallDistanceAt(): the distance to the nearest wall at a maze pixel (negative inside one).
float wallDistance(vec2 at) {
  vec2 pixel = floor(at);
  vec2 uv = vec2((pixel.x + 0.5) / uMazePixels.x, 1.0 - (pixel.y + 0.5) / uMazePixels.y);
  return (texture2D(uWallDistance, uv).r * 2.0 - 1.0) * WALL_DISTANCE_RANGE;
}

// light.ts softRayVisibility(): how much of the light's disc the point sees. The tiles at either end
// never block; elsewhere a wall inside the cone from the point to the disc hides part of it.
float rayVisibility(vec2 from, vec2 to) {
  vec2 fromTile = floor(from / TILE);
  vec2 toTile = floor(to / TILE);
  float visible = 1.0;
  for (int i = 0; i < RAY_SAMPLES; i++) {
    float t = float(i) / float(RAY_SAMPLES - 1);
    vec2 at = mix(from, to, t);
    vec2 tile = floor(at / TILE);
    if (tile == fromTile || tile == toTile) continue;
    float cone = max(LIGHT_SOURCE_RADIUS * (1.0 - t), 0.001);
    visible = min(visible, smoothstep(-cone, cone, wallDistance(at)));
    if (visible <= 0.0) break;
  }
  return visible;
}

// light.ts softLightAt(), without the colour.
float softLight(vec2 lightAt, float radius, float intensity, vec2 point) {
  float d = distance(point, lightAt);
  if (d >= radius) return 0.0;
  float visible = rayVisibility(lightAt, point);
  if (visible <= 0.0) return 0.0;
  return pow(1.0 - d / radius, FALLOFF_POWER) * intensity * visible;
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
  added += softLight(uTorch, TORCH_RADIUS, TORCH_INTENSITY, centre) * TORCH_COLOR;
  for (int i = 0; i < MAX_ENEMY_LIGHTS; i++) {
    vec4 enemy = uEnemyLight[i];
    if (enemy.z > 0.0) added += softLight(enemy.xy, enemy.z, enemy.w, centre) * uEnemyColor[i];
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
