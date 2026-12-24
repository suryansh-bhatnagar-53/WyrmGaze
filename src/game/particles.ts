/**
 * The caves' particles (ASSETS.md, "Particles"; Milestone 5, phase 6), as data and plain functions:
 * how each kind looks and moves, where each cave's are born, how many a second and how many at most,
 * and the ones the flowing lava and a burning hunter throw up. render/particleView.ts draws them; no
 * Phaser here, so it is unit-tested (tests/game/particles.test.ts).
 *
 * Maze pixels and seconds throughout. Particles are decoration only: they never touch the rules, so
 * they run on the frame's time (a paused scene freezes them) with their own seeded random.
 *
 * Every motion is a formula of the particle's age, so where a particle is never depends on how long
 * the frames were, and a cave can start already full (createParticles() gives each a random age).
 */
import { tileAt, type Grid, type Point } from '../core/grid';
import { clamp } from '../core/math';
import { createRandom, nextFloat, pickOne, type Random } from '../core/random';
import type { Rgb } from './render/light';

/** Pixels per tile: TILE_SIZE in display.ts, which imports Phaser and so can't be imported here. */
const TILE = 16;

/** A number picked evenly between min and max. */
export interface Range {
  readonly min: number;
  readonly max: number;
}

export type ParticleLook =
  /** In the emissive layer: drawn from it and added, so it shines in the dark. */
  | 'glow'
  /** Lit: shown only where the light is bright (dustAppearance()). */
  | 'dust'
  /** Lit like a sprite: tinted by the light where it is. */
  | 'smoke';

export type ParticleMotion =
  | { readonly kind: 'still' }
  /** A straight line in a random direction. */
  | { readonly kind: 'drift'; readonly speed: Range }
  /** A slow line in a random direction, weaving WEAVE_PX to either side of it (fireflies). */
  | { readonly kind: 'wander'; readonly speed: Range }
  /** Straight up, swaying `sway` px to either side. */
  | { readonly kind: 'rise'; readonly speed: Range; readonly sway: number }
  /** Falls a `distance` at `speed`, then lies where it landed (a drip). */
  | { readonly kind: 'fall'; readonly speed: number; readonly distance: Range }
  /** Thrown up, up to `spread` radians off straight up, then pulled down by `gravity` px/s² (sparks). */
  | { readonly kind: 'arc'; readonly speed: Range; readonly spread: number; readonly gravity: number };

export type ParticleFrames =
  /** These frames in order, spread evenly over the life. */
  | { readonly kind: 'overLife'; readonly names: readonly string[] }
  /** One of these, picked at birth. */
  | { readonly kind: 'pick'; readonly names: readonly string[] }
  /** Two frames taking turns, `hz` times a second each, from a random start. */
  | { readonly kind: 'blink'; readonly on: string; readonly off: string; readonly hz: number }
  /** `falling` until it lands, then `landed` in order over the rest of its life (a drip). */
  | { readonly kind: 'drip'; readonly falling: string; readonly landed: readonly string[] };

export interface ParticleKind {
  readonly look: ParticleLook;
  readonly frames: ParticleFrames;
  readonly motion: ParticleMotion;
  /** Seconds. */
  readonly life: number;
  /** Fades in and out over this many seconds at each end of its life (0: its frames do the fading). */
  readonly fade: number;
  /** Turned to face the way it travels (sparks: their frames are streaks pointing down). */
  readonly turns: boolean;
}

/** A firefly weaves this far to either side of its line, this many times a second. */
const WEAVE_PX = 6;
const WEAVE_HZ = 0.35;
/** Rising particles sway this many times a second. */
const SWAY_HZ = 0.5;

/** The kinds, with ASSETS.md's frames, motions and lives. */
export const PARTICLE_KINDS = {
  dust: {
    look: 'dust',
    frames: { kind: 'pick', names: ['dust0', 'dust1'] },
    motion: { kind: 'drift', speed: { min: 2, max: 4 } },
    life: 6,
    fade: 1,
    turns: false,
  },
  firefly: {
    look: 'glow',
    frames: { kind: 'blink', on: 'firefly0', off: 'firefly1', hz: 1 },
    motion: { kind: 'wander', speed: { min: 6, max: 10 } },
    life: 7,
    fade: 1,
    turns: false,
  },
  spore: {
    look: 'glow',
    frames: { kind: 'pick', names: ['spore0', 'spore1', 'spore2'] },
    motion: { kind: 'rise', speed: { min: 3, max: 6 }, sway: 3 },
    life: 6,
    fade: 1,
    turns: false,
  },
  sparkle: {
    look: 'glow',
    frames: { kind: 'overLife', names: ['sparkle0', 'sparkle1'] },
    motion: { kind: 'still' },
    life: 0.8,
    fade: 0,
    turns: false,
  },
  drip: {
    look: 'glow',
    frames: { kind: 'drip', falling: 'drip0', landed: ['drip1', 'drip2'] },
    motion: { kind: 'fall', speed: 70, distance: { min: 4, max: 12 } },
    life: 0.6,
    fade: 0,
    turns: false,
  },
  ripple: {
    look: 'glow',
    frames: { kind: 'overLife', names: ['drip1', 'drip2'] },
    motion: { kind: 'still' },
    life: 0.5,
    fade: 0,
    turns: false,
  },
  ember: {
    look: 'glow',
    frames: { kind: 'overLife', names: ['ember0', 'ember1', 'ember2', 'ember3'] },
    motion: { kind: 'rise', speed: { min: 10, max: 25 }, sway: 2 },
    life: 3,
    fade: 0,
    turns: false,
  },
  smoke: {
    look: 'smoke',
    frames: { kind: 'overLife', names: ['smoke0', 'smoke1', 'smoke2', 'smoke3'] },
    motion: { kind: 'rise', speed: { min: 6, max: 6 }, sway: 0 },
    life: 3,
    fade: 0,
    turns: false,
  },
  glint: {
    look: 'glow',
    frames: { kind: 'blink', on: 'glint0', off: 'glint1', hz: 2 },
    motion: { kind: 'still' },
    life: 2,
    fade: 0.5,
    turns: false,
  },
  /** Thrown up off the lava's front, nearly straight. */
  spark: {
    look: 'glow',
    frames: { kind: 'overLife', names: ['spark0', 'spark1', 'spark2'] },
    motion: { kind: 'arc', speed: { min: 20, max: 40 }, spread: 0.5, gravity: 60 },
    life: 0.6,
    fade: 0,
    turns: true,
  },
  /** A burning hunter's: the same sparks, thrown out wider. */
  burstSpark: {
    look: 'glow',
    frames: { kind: 'overLife', names: ['spark0', 'spark1', 'spark2'] },
    motion: { kind: 'arc', speed: { min: 20, max: 40 }, spread: 1.4, gravity: 60 },
    life: 0.6,
    fade: 0,
    turns: true,
  },
} as const satisfies Record<string, ParticleKind>;

export type ParticleKindName = keyof typeof PARTICLE_KINDS;

/**
 * Where particles are born, as a list of tiles (a particle starts at a random point inside one).
 * `underWallTops`: walls with an open tile below; a drip starts on the wall's bottom edge and falls
 * into the tile below. `glowingWalls`: the Forge's lava pits (glowingWallTiles()). `lavaFront`: lava
 * tiles next to open ground that isn't lava yet.
 */
export type SpawnArea = 'floor' | 'anywhere' | 'wallsByFloor' | 'underWallTops' | 'water' | 'glowingWalls' | 'lava' | 'lavaFront';

export interface Emitter {
  readonly kind: ParticleKindName;
  /** Where they are born, each area with its share (the shares add up to 1). */
  readonly from: readonly (readonly [SpawnArea, number])[];
  /** Born per second; with `perTile`, per second for each tile of the area (the lava's). */
  readonly rate: number;
  readonly perTile: boolean;
  /** The most alive at once. */
  readonly max: number;
}

const DUST: Emitter = { kind: 'dust', from: [['floor', 1]], rate: 40, perTile: false, max: 240 };

/** Each cave's own particles, by environment id (ASSETS.md's table). */
export const CAVE_PARTICLES: Readonly<Record<string, readonly Emitter[]>> = {
  'mossy-entrance': [DUST, { kind: 'firefly', from: [['floor', 1]], rate: 2, perTile: false, max: 14 }],
  'fungal-grotto': [{ kind: 'spore', from: [['anywhere', 1]], rate: 18, perTile: false, max: 110 }],
  'bone-hollow': [DUST],
  'crystal-veins': [{ kind: 'sparkle', from: [['wallsByFloor', 1]], rate: 35, perTile: false, max: 30 }],
  'flooded-tunnels': [
    { kind: 'drip', from: [['underWallTops', 1]], rate: 6, perTile: false, max: 8 },
    { kind: 'ripple', from: [['water', 1]], rate: 8, perTile: false, max: 8 },
  ],
  'kobold-mines': [DUST],
  'obsidian-forge': [
    {
      kind: 'ember',
      from: [
        ['glowingWalls', 0.6],
        ['anywhere', 0.4],
      ],
      rate: 50,
      perTile: false,
      max: 170,
    },
    { kind: 'smoke', from: [['glowingWalls', 1]], rate: 3, perTile: false, max: 12 },
  ],
  'wyrms-antechamber': [{ kind: 'glint', from: [['anywhere', 1]], rate: 30, perTile: false, max: 60 }],
};

/** In any cave, once the lava flows: sparks off its front, embers and smoke off every lava tile. */
export const LAVA_PARTICLES: readonly Emitter[] = [
  { kind: 'spark', from: [['lavaFront', 1]], rate: 0.3, perTile: true, max: 80 },
  { kind: 'ember', from: [['lava', 1]], rate: 1, perTile: true, max: 120 },
  { kind: 'smoke', from: [['lava', 1]], rate: 1 / 8, perTile: true, max: 30 },
];

/** A hunter burning: this many sparks and smoke puffs, once, from its tile (no cap: it happens once). */
export const BURN_BURST = { sparks: 6, smoke: 1 } as const;

/** A cave's emitters, its own and the lava's. */
export function caveEmitters(environmentId: string): readonly Emitter[] {
  return [...(CAVE_PARTICLES[environmentId] ?? []), ...LAVA_PARTICLES];
}

// ---------------------------------------------------------------------------
// Where they are born.

/** An image's pixels: row after row, `channels` values a pixel (3 for RGB, 4 for RGBA). */
export interface PixelData {
  readonly width: number;
  readonly height: number;
  readonly channels: number;
  readonly data: ArrayLike<number>;
}

/** A pixel glows when a channel of the emissive layer is above this (of 255). */
export const GLOW_PIXEL_LEVEL = 64;
/**
 * A wall tile is a lava pit when more than this share of its pixels glow. Measured on the Forge's art:
 * its pits glow on 0.58–0.66 of their pixels, every other tile on 0.15 at most (the exit).
 */
export const GLOWING_WALL_SHARE = 0.4;

/**
 * The walls the art paints glowing: the Obsidian Forge's lava pits (ASSETS.md: they stay walls, and
 * the maze file doesn't know them, so they are found in the emissive layer before the maze starts).
 * Only the tile rows from `fromRow` up to (not including) `toRow`: the ladder looks a few rows a
 * frame (render/mazePrep.ts).
 */
export function glowingWallTiles(emissive: PixelData, grid: Grid, fromRow = 0, toRow = grid.height): Point[] {
  const found: Point[] = [];
  for (let ty = Math.max(0, fromRow); ty < Math.min(grid.height, toRow); ty++) {
    for (let tx = 0; tx < grid.width; tx++) {
      if (tileAt(grid, { x: tx, y: ty }) !== 'wall') continue;
      let glowing = 0;
      for (let y = ty * TILE; y < (ty + 1) * TILE; y++) {
        for (let x = tx * TILE; x < (tx + 1) * TILE; x++) {
          const at = (y * emissive.width + x) * emissive.channels;
          const r = emissive.data[at] ?? 0;
          const g = emissive.data[at + 1] ?? 0;
          const b = emissive.data[at + 2] ?? 0;
          if (Math.max(r, g, b) > GLOW_PIXEL_LEVEL) glowing++;
        }
      }
      if (glowing / (TILE * TILE) > GLOWING_WALL_SHARE) found.push({ x: tx, y: ty });
    }
  }
  return found;
}

type StillArea = Exclude<SpawnArea, 'lava' | 'lavaFront'>;

/** The areas that never change while a maze is played (all but the lava's). */
export function stillAreas(grid: Grid, glowingWalls: readonly Point[]): Record<StillArea, Point[]> {
  const areas: Record<StillArea, Point[]> = {
    floor: [],
    anywhere: [],
    wallsByFloor: [],
    underWallTops: [],
    water: [],
    glowingWalls: [...glowingWalls],
  };
  const open = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < grid.width && y < grid.height && tileAt(grid, { x, y }) !== 'wall';
  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      const tile = { x, y };
      areas.anywhere.push(tile);
      const kind = tileAt(grid, tile);
      if (kind === 'water') areas.water.push(tile);
      if (kind !== 'wall') {
        areas.floor.push(tile);
        continue;
      }
      if (open(x, y - 1) || open(x + 1, y) || open(x, y + 1) || open(x - 1, y)) areas.wallsByFloor.push(tile);
      if (open(x, y + 1)) areas.underWallTops.push(tile);
    }
  }
  return areas;
}

/** Lava tiles next to open ground that isn't lava yet (the exit never burns, so it stays a front). */
export function lavaFrontTiles(grid: Grid, lava: readonly Point[], isLava: (x: number, y: number) => boolean): Point[] {
  const openNotLava = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < grid.width && y < grid.height && tileAt(grid, { x, y }) !== 'wall' && !isLava(x, y);
  return lava.filter(({ x, y }) => openNotLava(x, y - 1) || openNotLava(x + 1, y) || openNotLava(x, y + 1) || openNotLava(x - 1, y));
}

// ---------------------------------------------------------------------------
// The particles themselves.

export interface Particle {
  readonly kind: ParticleKindName;
  /** The emitter it came from (its place in the system's list), or -1 for a burst. */
  readonly emitter: number;
  /** Where it was born. */
  readonly originX: number;
  readonly originY: number;
  /** Its speed (px/s) and direction (radians, 0 = right, down is positive), picked at birth. */
  readonly speed: number;
  readonly heading: number;
  /** A number from 0 to 1 picked at birth: where its sway, blink and weave start, and the frame `pick` shows. */
  readonly seed: number;
  /** When a falling particle lands, in seconds after its birth (Infinity for the rest). */
  readonly landsAt: number;
  /** Seconds since its birth. */
  age: number;
  /** Where it is now (after the last step). */
  x: number;
  y: number;
}

export interface ParticleSystem {
  readonly grid: Grid;
  readonly emitters: readonly Emitter[];
  readonly random: Random;
  readonly areas: Record<SpawnArea, Point[]>;
  /** 1 where the tile is lava (row by row). */
  readonly lava: Uint8Array;
  /** Births owed to each emitter: rate × time adds up here, and a whole one is a particle. */
  readonly owed: number[];
  /** How many of each emitter's are alive. */
  readonly alive: number[];
  readonly particles: Particle[];
}

export interface ParticleSystemOptions {
  readonly grid: Grid;
  readonly emitters: readonly Emitter[];
  /** The Forge's lava pits (glowingWallTiles()); empty elsewhere. */
  readonly glowingWalls: readonly Point[];
  readonly seed: number;
}

/**
 * A maze's particles, already as many as a cave in full swing holds: each steady emitter starts with
 * rate × life of its particles (at most its max), at random ages, so the dust doesn't take 6 s to
 * appear. The lava's start with the lava.
 */
export function createParticles(options: ParticleSystemOptions): ParticleSystem {
  const { grid, emitters } = options;
  const system: ParticleSystem = {
    grid,
    emitters,
    random: createRandom(options.seed),
    areas: { ...stillAreas(grid, options.glowingWalls), lava: [], lavaFront: [] },
    lava: new Uint8Array(grid.width * grid.height),
    owed: emitters.map(() => 0),
    alive: emitters.map(() => 0),
    particles: [],
  };
  emitters.forEach((emitter, index) => {
    if (emitter.perTile) return;
    const life = PARTICLE_KINDS[emitter.kind].life;
    const count = Math.min(emitter.max, Math.round(emitter.rate * life));
    for (let i = 0; i < count; i++) {
      const particle = spawnFrom(system, index);
      if (!particle) continue;
      particle.age = nextFloat(system.random) * life;
      place(particle);
    }
  });
  return system;
}

/** Tiles that just became lava (lava only ever grows). */
export function addLava(system: ParticleSystem, tiles: readonly Point[]): void {
  const { grid, lava, areas } = system;
  for (const tile of tiles) {
    const index = tile.y * grid.width + tile.x;
    if (lava[index] === 1) continue;
    lava[index] = 1;
    areas.lava.push(tile);
  }
  areas.lavaFront = lavaFrontTiles(grid, areas.lava, (x, y) => lava[y * grid.width + x] === 1);
}

/** A hunter burning on `tile`: BURN_BURST's sparks and smoke from the tile's middle. */
export function burnBurst(system: ParticleSystem, tile: Point): void {
  const x = tile.x * TILE + TILE / 2;
  const y = tile.y * TILE + TILE / 2;
  for (let i = 0; i < BURN_BURST.sparks; i++) born(system, 'burstSpark', -1, x, y);
  for (let i = 0; i < BURN_BURST.smoke; i++) born(system, 'smoke', -1, x, y);
}

/**
 * Moves time on by `seconds`: particles age and move, those at the end of their life or out of the
 * maze go, and each emitter adds its new ones (none while it is at its max).
 */
export function stepParticles(system: ParticleSystem, seconds: number): void {
  const { particles, alive } = system;
  const width = system.grid.width * TILE;
  const height = system.grid.height * TILE;
  // Backwards, so the last particle, moved into a gone one's place, has already been stepped.
  for (let i = particles.length - 1; i >= 0; i--) {
    const particle = particles[i];
    if (!particle) continue;
    particle.age += seconds;
    place(particle);
    const gone = particle.age >= PARTICLE_KINDS[particle.kind].life || particle.x < 0 || particle.y < 0 || particle.x >= width || particle.y >= height;
    if (!gone) continue;
    const last = particles.pop();
    if (last && last !== particle) particles[i] = last;
    if (particle.emitter >= 0) alive[particle.emitter] = (alive[particle.emitter] ?? 1) - 1;
  }

  system.emitters.forEach((emitter, index) => {
    const tiles = emitter.perTile ? (system.areas[emitter.from[0]?.[0] ?? 'lava'].length) : 1;
    let owed = (system.owed[index] ?? 0) + emitter.rate * tiles * seconds;
    while (owed >= 1) {
      owed -= 1;
      if ((alive[index] ?? 0) < emitter.max) spawnFrom(system, index);
    }
    system.owed[index] = owed;
  });
}

/** A new particle from emitter `index`, in one of its areas (picked by their shares); none if that area is empty. */
function spawnFrom(system: ParticleSystem, index: number): Particle | null {
  const emitter = system.emitters[index];
  if (!emitter) return null;
  const { random } = system;
  let roll = nextFloat(random);
  let area = emitter.from[emitter.from.length - 1]?.[0] ?? 'anywhere';
  for (const [candidate, share] of emitter.from) {
    if (roll < share) {
      area = candidate;
      break;
    }
    roll -= share;
  }
  const tiles = system.areas[area];
  if (tiles.length === 0) return null;
  const tile = pickOne(random, tiles);
  const x = tile.x * TILE + nextFloat(random) * TILE;
  // A drip hangs from the wall's bottom edge; everything else starts anywhere in its tile.
  const y = area === 'underWallTops' ? (tile.y + 1) * TILE : tile.y * TILE + nextFloat(random) * TILE;
  return born(system, emitter.kind, index, x, y);
}

function born(system: ParticleSystem, kindName: ParticleKindName, emitter: number, x: number, y: number): Particle {
  const { random } = system;
  const motion: ParticleMotion = PARTICLE_KINDS[kindName].motion;
  const between = (range: Range): number => range.min + nextFloat(random) * (range.max - range.min);
  let speed = 0;
  let heading = 0;
  let landsAt = Infinity;
  switch (motion.kind) {
    case 'still':
      break;
    case 'drift':
    case 'wander':
      speed = between(motion.speed);
      heading = nextFloat(random) * 2 * Math.PI;
      break;
    case 'rise':
      speed = between(motion.speed);
      heading = -Math.PI / 2;
      break;
    case 'fall':
      speed = motion.speed;
      heading = Math.PI / 2;
      landsAt = between(motion.distance) / motion.speed;
      break;
    case 'arc':
      speed = between(motion.speed);
      heading = -Math.PI / 2 + (nextFloat(random) * 2 - 1) * motion.spread;
      break;
  }
  const particle: Particle = {
    kind: kindName,
    emitter,
    originX: x,
    originY: y,
    speed,
    heading,
    seed: nextFloat(random),
    landsAt,
    age: 0,
    x,
    y,
  };
  system.particles.push(particle);
  if (emitter >= 0) system.alive[emitter] = (system.alive[emitter] ?? 0) + 1;
  return particle;
}

/** Puts a particle where its motion has taken it by its age. */
function place(particle: Particle): void {
  const at = particlePosition(particle);
  particle.x = at.x;
  particle.y = at.y;
}

/** Where a particle is at its age: its motion's formula. */
export function particlePosition(particle: Particle): Point {
  const motion: ParticleMotion = PARTICLE_KINDS[particle.kind].motion;
  const { originX, originY, speed, heading, age, seed } = particle;
  const along = { x: Math.cos(heading) * speed * age, y: Math.sin(heading) * speed * age };
  switch (motion.kind) {
    case 'still':
      return { x: originX, y: originY };
    case 'drift':
      return { x: originX + along.x, y: originY + along.y };
    case 'wander': {
      // Sideways from its line (the heading turned a quarter), back and forth.
      const weave = WEAVE_PX * Math.sin(2 * Math.PI * (WEAVE_HZ * age + seed));
      return { x: originX + along.x - Math.sin(heading) * weave, y: originY + along.y + Math.cos(heading) * weave };
    }
    case 'rise':
      return { x: originX + motion.sway * Math.sin(2 * Math.PI * (SWAY_HZ * age + seed)), y: originY - speed * age };
    case 'fall':
      return { x: originX, y: originY + speed * Math.min(age, particle.landsAt) };
    case 'arc':
      return { x: originX + along.x, y: originY + along.y + (motion.gravity * age * age) / 2 };
  }
}

/** The way a particle is travelling, as a turn for its frame (frames point down): for kinds that turn. */
export function particleRotation(particle: Particle): number {
  const motion: ParticleMotion = PARTICLE_KINDS[particle.kind].motion;
  const gravity = motion.kind === 'arc' ? motion.gravity : 0;
  const vx = Math.cos(particle.heading) * particle.speed;
  const vy = Math.sin(particle.heading) * particle.speed + gravity * particle.age;
  return Math.atan2(vy, vx) - Math.PI / 2;
}

/** The frame a particle shows at its age. */
export function particleFrame(particle: Particle): string {
  const kind: ParticleKind = PARTICLE_KINDS[particle.kind];
  const frames = kind.frames;
  const nth = (names: readonly string[], share: number): string =>
    names[clamp(Math.floor(share * names.length), 0, names.length - 1)] ?? names[0] ?? '';
  switch (frames.kind) {
    case 'overLife':
      return nth(frames.names, particle.age / kind.life);
    case 'pick':
      return nth(frames.names, particle.seed);
    case 'blink':
      return Math.floor(2 * (frames.hz * particle.age + particle.seed)) % 2 === 0 ? frames.on : frames.off;
    case 'drip':
      if (particle.age < particle.landsAt) return frames.falling;
      return nth(frames.landed, (particle.age - particle.landsAt) / (kind.life - particle.landsAt));
  }
}

/** How much of a particle shows from its fade in and out: 0 to 1. */
export function particleFade(particle: Particle): number {
  const kind: ParticleKind = PARTICLE_KINDS[particle.kind];
  if (kind.fade <= 0) return 1;
  return clamp(Math.min(particle.age, kind.life - particle.age) / kind.fade, 0, 1);
}

/**
 * Dust is lit (ASSETS.md): it shows only where the light's brightness (the mean of its channels, as
 * the concept art measures it) is above DUST_MIN_LIGHT, fading in up to DUST_FULL_LIGHT so a mote
 * drifting out of the torch light fades rather than blinks out, and takes the light's colour warmed a
 * little (× 1, 0.95, 0.85, the concept art's), at most white.
 */
export const DUST_MIN_LIGHT = 0.45;
export const DUST_FULL_LIGHT = 0.75;
const DUST_WARMTH: Rgb = [1, 0.95, 0.85];

export function dustAppearance(light: Rgb): { readonly alpha: number; readonly tint: Rgb } {
  const brightness = (light[0] + light[1] + light[2]) / 3;
  const alpha = clamp((brightness - DUST_MIN_LIGHT) / (DUST_FULL_LIGHT - DUST_MIN_LIGHT), 0, 1);
  const tint: Rgb = [Math.min(1, light[0] * DUST_WARMTH[0]), Math.min(1, light[1] * DUST_WARMTH[1]), Math.min(1, light[2] * DUST_WARMTH[2])];
  return { alpha, tint };
}
