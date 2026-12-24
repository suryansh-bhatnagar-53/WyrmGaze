// The caves' particles (src/game/particles.ts; ASSETS.md, "Particles"): the pack's frames, each cave's
// table, the caps, where each kind is born, how it moves and which frame it shows, and the Forge's lava
// pits found in its real art.
import { describe, expect, it } from 'vitest';
import { parseGrid, tileAt, type Grid, type Point } from '../../src/core/grid';
import { ATLASES, mazeArtId, mazeImages } from '../../src/game/assets/manifest';
import { allEnvironments, allMazes, mazeLayoutById } from '../../src/game/content';
import {
  BURN_BURST,
  CAVE_PARTICLES,
  DUST_FULL_LIGHT,
  DUST_MIN_LIGHT,
  LAVA_PARTICLES,
  PARTICLE_KINDS,
  addLava,
  burnBurst,
  caveEmitters,
  createParticles,
  dustAppearance,
  glowingWallTiles,
  lavaFrontTiles,
  particleFade,
  particleFrame,
  particlePosition,
  particleRotation,
  stepParticles,
  type Particle,
  type ParticleKind,
  type ParticleKindName,
  type ParticleSystem,
} from '../../src/game/particles';
import { readPublicBytes, readPublicJson } from '../../scripts/publicFiles.js';
import { decodePng } from './pngPixels';

const TILE = 16;
const STEP = 1 / 60;

function emissiveOf(artId: string): ReturnType<typeof decodePng> {
  return decodePng(readPublicBytes(mazeImages(artId).find((image) => image.file.endsWith('.emissive.png'))?.file ?? ''));
}

/** The Forge's pits in its base art, and in its open layout's art. */
const forge = mazeLayoutById('obsidian-forge', 'base');
const forgeOpen = mazeLayoutById('obsidian-forge', 'open');
const forgePits = glowingWallTiles(emissiveOf('obsidian-forge'), forge.grid);
const forgeOpenPits = glowingWallTiles(emissiveOf(mazeArtId('obsidian-forge', 'open')), forgeOpen.grid);

const key = (p: Point): string => `${p.x},${p.y}`;
const tileOf = (x: number, y: number): Point => ({ x: Math.floor(x / TILE), y: Math.floor(y / TILE) });

/** Every open tile of a grid (where lava can be). */
function openTiles(grid: Grid): Point[] {
  const tiles: Point[] = [];
  for (let y = 0; y < grid.height; y++) for (let x = 0; x < grid.width; x++) if (tileAt(grid, { x, y }) !== 'wall') tiles.push({ x, y });
  return tiles;
}

function countByEmitter(system: ParticleSystem): number[] {
  const counts = system.emitters.map(() => 0);
  for (const particle of system.particles) if (particle.emitter >= 0) counts[particle.emitter] = (counts[particle.emitter] ?? 0) + 1;
  return counts;
}

/** A particle of `kind` born at (100, 100) going up at 20 px/s, for checking motions and frames (a drip lands at 0.1 s). */
function lone(kind: ParticleKindName): Particle {
  return {
    kind,
    emitter: -1,
    originX: 100,
    originY: 100,
    speed: 20,
    heading: -Math.PI / 2,
    seed: 0.25,
    landsAt: kind === 'drip' ? 0.1 : Infinity,
    age: 0,
    x: 100,
    y: 100,
  };
}

describe('the particle kinds (sprites/particles)', () => {
  const frames = Object.keys((readPublicJson(ATLASES.particles.frames) as { frames: Record<string, unknown> }).frames);
  const kinds = Object.entries(PARTICLE_KINDS) as [ParticleKindName, ParticleKind][];
  const namesOf = (kind: ParticleKind): string[] => {
    const f = kind.frames;
    if (f.kind === 'blink') return [f.on, f.off];
    if (f.kind === 'drip') return [f.falling, ...f.landed];
    return [...f.names];
  };

  it('use only frames the atlas has', () => {
    for (const [name, kind] of kinds) for (const frame of namesOf(kind)) expect(frames, name).toContain(frame);
  });

  it('glow exactly when their frames are in the emissive layer (all but dust and smoke)', () => {
    for (const [name, kind] of kinds) {
      const lit = namesOf(kind).every((frame) => frame.startsWith('dust') || frame.startsWith('smoke'));
      expect(kind.look === 'glow', name).toBe(!lit);
    }
  });
});

describe("each cave's particles (ASSETS.md's table)", () => {
  it('every cave has its own, and nothing else is listed', () => {
    expect(Object.keys(CAVE_PARTICLES).sort()).toEqual(allEnvironments().map((environment) => environment.id).sort());
  });

  it("every emitter's areas share out all of its births", () => {
    for (const emitter of [...Object.values(CAVE_PARTICLES).flat(), ...LAVA_PARTICLES]) {
      expect(emitter.from.reduce((sum, [, share]) => sum + share, 0)).toBeCloseTo(1, 10);
    }
  });

  it("keeps the table's numbers (a few pinned)", () => {
    const [embers, smoke] = CAVE_PARTICLES['obsidian-forge'] ?? [];
    expect(embers).toMatchObject({ kind: 'ember', rate: 50, max: 170, from: [['glowingWalls', 0.6], ['anywhere', 0.4]] });
    expect(smoke).toMatchObject({ kind: 'smoke', rate: 3, max: 12 });
    expect(CAVE_PARTICLES['mossy-entrance']?.map((e) => [e.kind, e.rate, e.max])).toEqual([['dust', 40, 240], ['firefly', 2, 14]]);
    expect(LAVA_PARTICLES.map((e) => [e.kind, e.rate, e.perTile, e.max])).toEqual([
      ['spark', 0.3, true, 80],
      ['ember', 1, true, 120],
      ['smoke', 1 / 8, true, 30],
    ]);
    expect(PARTICLE_KINDS.ember.life).toBe(3);
    expect(PARTICLE_KINDS.spark.motion).toMatchObject({ gravity: 60, speed: { min: 20, max: 40 } });
  });
});

describe("the Forge's lava pits (walls the art paints glowing; found in its emissive layer)", () => {
  it('are 26 in the base art, the five openings among them', () => {
    expect(forgePits).toHaveLength(26);
    const pits = new Set(forgePits.map(key));
    for (const opening of forgeOpen.openings) expect(pits.has(key(opening)), key(opening)).toBe(true);
  });

  it('are the other 21 in the open layout: the cooled pits are floor there', () => {
    expect(forgeOpenPits).toHaveLength(21);
    const open = new Set(forgeOpenPits.map(key));
    for (const opening of forgeOpen.openings) expect(open.has(key(opening))).toBe(false);
    expect(forgeOpenPits.every((pit) => forgePits.some((p) => p.x === pit.x && p.y === pit.y))).toBe(true);
  });

  it('come out the same looked for a few rows at a time (as the ladder does) as all at once', () => {
    const emissive = emissiveOf('obsidian-forge');
    const inPieces = [0, 4, 8, 12].flatMap((row) => glowingWallTiles(emissive, forge.grid, row, row + 4));
    expect(inPieces).toEqual(forgePits);
  });
});

describe('a cave in full swing', () => {
  it('starts full: each emitter holds rate × life of its particles, at most its max', () => {
    const mossy = allMazes().find((maze) => maze.environmentId === 'mossy-entrance');
    if (!mossy) throw new Error('no Mossy Entrance');
    const system = createParticles({ grid: mossy.grid, emitters: caveEmitters('mossy-entrance'), glowingWalls: [], seed: 7 });
    expect(countByEmitter(system).slice(0, 2)).toEqual([240, 14]);
    // Spread over their lives, not all newborn.
    const ages = system.particles.map((particle) => particle.age);
    expect(Math.max(...ages)).toBeGreaterThan(4);
    expect(Math.min(...ages)).toBeLessThan(1);
  });

  it("never holds more than an emitter's max, in any cave, with lava everywhere", () => {
    for (const maze of allMazes()) {
      const pits = maze.environmentId === 'obsidian-forge' ? forgePits : [];
      const system = createParticles({ grid: maze.grid, emitters: caveEmitters(maze.environmentId), glowingWalls: pits, seed: 3 });
      const open = openTiles(maze.grid).filter((tile) => !(tile.x === maze.exit.x && tile.y === maze.exit.y));
      // Checked every frame, asserted once per maze (thousands of expect() calls made this test slow).
      const most = system.emitters.map(() => 0);
      let framesTallyWrong = 0;
      for (let frame = 0; frame < 60 * 12; frame++) {
        // The lava comes at 2 s, a ring every 400 ms, as far as it goes.
        if (frame >= 120 && frame % 24 === 0) addLava(system, open.slice(0, ((frame - 120) / 24 + 1) * 40));
        stepParticles(system, STEP);
        const counts = countByEmitter(system);
        if (system.emitters.some((_, i) => (counts[i] ?? 0) !== system.alive[i])) framesTallyWrong++;
        system.emitters.forEach((_, i) => (most[i] = Math.max(most[i] ?? 0, counts[i] ?? 0)));
      }
      expect(framesTallyWrong, `${maze.id}: frames whose alive tally was wrong`).toBe(0);
      system.emitters.forEach((emitter, i) => expect(most[i] ?? 0, `${maze.id} ${emitter.kind}`).toBeLessThanOrEqual(emitter.max));
      // With lava everywhere the lava's own embers are at their cap (1 a tile a second, 3 s each).
      const lavaEmbers = system.emitters.findIndex((e) => e.perTile && e.kind === 'ember');
      expect(system.alive[lavaEmbers], maze.id).toBe(LAVA_PARTICLES[1]?.max);
    }
  });
});

describe('where they are born', () => {
  /** Every particle born during `seconds` (the newborn have age 0 after the step that made them). */
  function births(system: ParticleSystem, seconds: number): Particle[] {
    const born: Particle[] = [];
    const seen = new Set<Particle>(system.particles);
    for (let t = 0; t < seconds; t += STEP) {
      stepParticles(system, STEP);
      for (const particle of system.particles) {
        if (!seen.has(particle)) born.push(particle);
        seen.add(particle);
      }
    }
    return born;
  }
  const mazeOf = (environmentId: string) => {
    const maze = allMazes().find((candidate) => candidate.environmentId === environmentId);
    if (!maze) throw new Error(environmentId);
    return maze;
  };
  const open = (grid: Grid, p: Point): boolean => tileAt(grid, p) !== 'wall';

  it('dust on the floor, fireflies on the floor', () => {
    const { grid } = mazeOf('mossy-entrance');
    const system = createParticles({ grid, emitters: caveEmitters('mossy-entrance'), glowingWalls: [], seed: 5 });
    const born = births(system, 10);
    expect(born.length).toBeGreaterThan(100);
    for (const particle of born) expect(open(grid, tileOf(particle.originX, particle.originY))).toBe(true);
  });

  it('sparkles on walls next to the floor', () => {
    const { grid } = mazeOf('crystal-veins');
    const born = births(createParticles({ grid, emitters: caveEmitters('crystal-veins'), glowingWalls: [], seed: 5 }), 3);
    expect(born.length).toBeGreaterThan(20);
    for (const particle of born) {
      const tile = tileOf(particle.originX, particle.originY);
      expect(tileAt(grid, tile)).toBe('wall');
      const nextToFloor = [
        { x: tile.x, y: tile.y - 1 },
        { x: tile.x + 1, y: tile.y },
        { x: tile.x, y: tile.y + 1 },
        { x: tile.x - 1, y: tile.y },
      ].some((p) => p.x >= 0 && p.y >= 0 && p.x < grid.width && p.y < grid.height && open(grid, p));
      expect(nextToFloor).toBe(true);
    }
  });

  it('drips from the bottom edge of a wall over open ground, ripples on the water', () => {
    const { grid } = mazeOf('flooded-tunnels');
    const born = births(createParticles({ grid, emitters: caveEmitters('flooded-tunnels'), glowingWalls: [], seed: 5 }), 10);
    const drips = born.filter((particle) => particle.kind === 'drip');
    const ripples = born.filter((particle) => particle.kind === 'ripple');
    expect(drips.length).toBeGreaterThan(20);
    expect(ripples.length).toBeGreaterThan(20);
    for (const drip of drips) {
      expect(drip.originY % TILE).toBe(0);
      const below = tileOf(drip.originX, drip.originY);
      expect(tileAt(grid, { x: below.x, y: below.y - 1 })).toBe('wall');
      expect(open(grid, below)).toBe(true);
    }
    for (const ripple of ripples) expect(tileAt(grid, tileOf(ripple.originX, ripple.originY))).toBe('water');
  });

  it("the Forge's smoke over its pits, about 60% of its embers too", () => {
    const system = createParticles({ grid: forge.grid, emitters: caveEmitters('obsidian-forge'), glowingWalls: forgePits, seed: 5 });
    const born = births(system, 20);
    const pits = new Set(forgePits.map(key));
    const overPits = (particle: Particle): boolean => pits.has(key(tileOf(particle.originX, particle.originY)));
    const smoke = born.filter((particle) => particle.kind === 'smoke');
    expect(smoke.length).toBeGreaterThan(10);
    expect(smoke.every(overPits)).toBe(true);
    const embers = born.filter((particle) => particle.kind === 'ember');
    // 40% anywhere also lands on a pit now and then (26 of 435 tiles).
    const share = embers.filter(overPits).length / embers.length;
    expect(share).toBeGreaterThan(0.55);
    expect(share).toBeLessThan(0.7);
  });

  it("the lava's embers and smoke on lava, its sparks on the lava's front", () => {
    const grid = parseGrid(['#########', '#.......#', '#########']);
    const system = createParticles({ grid, emitters: LAVA_PARTICLES, glowingWalls: [], seed: 5 });
    const lava = [1, 2, 3].map((x) => ({ x, y: 1 }));
    addLava(system, lava);
    const born = births(system, 30);
    for (const particle of born) {
      const tile = tileOf(particle.originX, particle.originY);
      if (particle.kind === 'spark') expect(key(tile)).toBe('3,1');
      else expect(tile.y === 1 && tile.x >= 1 && tile.x <= 3).toBe(true);
    }
    expect(born.some((particle) => particle.kind === 'spark')).toBe(true);
  });
});

describe("the lava's front", () => {
  const grid = parseGrid(['#######', '#.....#', '###.###', '#######']);
  it('is the lava next to open ground that is not lava yet', () => {
    const lava = [
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 3, y: 1 },
    ];
    const isLava = (x: number, y: number): boolean => y === 1 && x >= 1 && x <= 3;
    expect(lavaFrontTiles(grid, lava, isLava)).toEqual([{ x: 3, y: 1 }]);
  });

  it('is gone once all the ground is lava, but for the tiles round one left open (the exit never burns)', () => {
    const all = openTiles(grid);
    expect(lavaFrontTiles(grid, all, () => true)).toEqual([]);
    const exit = { x: 3, y: 2 };
    const lava = all.filter((tile) => key(tile) !== key(exit));
    expect(lavaFrontTiles(grid, lava, (x, y) => !(x === exit.x && y === exit.y))).toEqual([{ x: 3, y: 1 }]);
  });
});

describe('a hunter burning', () => {
  it("throws 6 sparks and a puff of smoke from its tile's middle, outside every emitter's count", () => {
    const system = createParticles({ grid: forge.grid, emitters: LAVA_PARTICLES, glowingWalls: [], seed: 2 });
    burnBurst(system, { x: 4, y: 3 });
    expect(system.particles.map((particle) => particle.kind)).toEqual([...Array<string>(BURN_BURST.sparks).fill('burstSpark'), 'smoke']);
    for (const particle of system.particles) expect([particle.originX, particle.originY, particle.emitter]).toEqual([72, 56, -1]);
    expect(system.alive).toEqual([0, 0, 0]);
  });
});

describe('how they move', () => {
  it('rising ones go up at their speed, swaying side to side about where they were born', () => {
    const ember = { ...lone('ember'), speed: 20, age: 1 };
    const at = particlePosition(ember);
    expect(at.y).toBeCloseTo(80, 10);
    expect(Math.abs(at.x - 100)).toBeLessThanOrEqual(2);
  });

  it('sparks fly up, slow, and fall back (gravity 60 px/s²), turned the way they travel', () => {
    const spark = { ...lone('spark'), speed: 30, heading: -Math.PI / 2 };
    const y = (age: number): number => particlePosition({ ...spark, age }).y;
    expect(y(0.25)).toBeLessThan(100);
    expect(y(0.5)).toBeLessThan(y(0.25)); // still rising: the top is at 30 / 60 = 0.5 s
    expect(y(0.6)).toBeGreaterThan(y(0.5));
    // Frames point down: a spark going straight up is turned half round; at its top, a quarter.
    expect(Math.abs(particleRotation({ ...spark, age: 0 }))).toBeCloseTo(Math.PI, 10);
    expect(particleRotation({ ...spark, heading: 0, age: 0 })).toBeCloseTo(-Math.PI / 2, 10);
  });

  it('a drip falls until it lands, then lies there', () => {
    const drip = lone('drip'); // lands at 0.1 s: 7 px at 70 px/s
    const at = (age: number): Point => particlePosition({ ...drip, speed: 70, age });
    expect(at(0.05).y).toBeCloseTo(103.5, 10);
    expect(at(0.1).y).toBeCloseTo(107, 10);
    expect(at(0.5).y).toBeCloseTo(107, 10);
  });

  it('a particle that leaves the maze is gone', () => {
    const grid = parseGrid(['#.#', '#.#']);
    const system = createParticles({ grid, emitters: [], glowingWalls: [], seed: 1 });
    burnBurst(system, { x: 1, y: 0 }); // the smoke rises 6 px/s from y 8: out of the top after 1.33 s
    for (let t = 0; t < 1.5; t += STEP) stepParticles(system, STEP);
    expect(system.particles).toEqual([]);
  });
});

describe('which frame they show', () => {
  it('embers cool over their life, ember0 to ember3', () => {
    const ember = lone('ember');
    expect(particleFrame({ ...ember, age: 0 })).toBe('ember0');
    expect(particleFrame({ ...ember, age: 1 })).toBe('ember1');
    expect(particleFrame({ ...ember, age: 2.99 })).toBe('ember3');
  });

  it('a drip shows drip0 while falling, then drip1 and drip2 where it lands', () => {
    const drip = lone('drip');
    expect(particleFrame({ ...drip, age: 0.05 })).toBe('drip0');
    expect(particleFrame({ ...drip, age: 0.2 })).toBe('drip1');
    expect(particleFrame({ ...drip, age: 0.55 })).toBe('drip2');
  });

  it('fireflies blink about once a second', () => {
    const firefly = { ...lone('firefly'), seed: 0 };
    expect(particleFrame({ ...firefly, age: 0.1 })).toBe('firefly0');
    expect(particleFrame({ ...firefly, age: 0.6 })).toBe('firefly1');
    expect(particleFrame({ ...firefly, age: 1.1 })).toBe('firefly0');
  });

  it('dust, fireflies, spores and glints fade in and out; the rest leave that to their frames', () => {
    const dust = lone('dust');
    expect(particleFade({ ...dust, age: 0 })).toBe(0);
    expect(particleFade({ ...dust, age: 3 })).toBe(1);
    expect(particleFade({ ...dust, age: 5.5 })).toBeCloseTo(0.5, 10);
    expect(particleFade({ ...lone('ember'), age: 0 })).toBe(1);
  });
});

describe('dust in the light (ASSETS.md: shown only where the light is above 0.45)', () => {
  it('is hidden at 0.45 and below, fully shown from 0.75, in between between', () => {
    expect(dustAppearance([0.45, 0.45, 0.45]).alpha).toBe(0);
    expect(dustAppearance([0.2, 0.2, 0.2]).alpha).toBe(0);
    expect(dustAppearance([DUST_FULL_LIGHT, DUST_FULL_LIGHT, DUST_FULL_LIGHT]).alpha).toBe(1);
    const half = (DUST_MIN_LIGHT + DUST_FULL_LIGHT) / 2;
    expect(dustAppearance([half, half, half]).alpha).toBeCloseTo(0.5, 10);
  });

  it("takes the light's colour, warmed a little, never above white", () => {
    expect(dustAppearance([0.5, 0.5, 0.5]).tint).toEqual([0.5, 0.475, 0.425]);
    expect(dustAppearance([2, 2, 2]).tint).toEqual([1, 1, 1]);
  });
});

describe('the same seed', () => {
  it('gives the same particles; another seed, others', () => {
    const run = (seed: number): string => {
      const system = createParticles({ grid: forge.grid, emitters: caveEmitters('obsidian-forge'), glowingWalls: forgePits, seed });
      for (let i = 0; i < 120; i++) stepParticles(system, STEP);
      return JSON.stringify(system.particles.map((p) => [p.kind, p.x.toFixed(3), p.y.toFixed(3)]));
    };
    expect(run(9)).toBe(run(9));
    expect(run(9)).not.toBe(run(10));
  });
});
