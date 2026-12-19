import { describe, expect, it } from 'vitest';
import mossyEntrance from '../../src/data/mazes/mossy-entrance.json';
import { distanceAt } from '../../src/core/bfs';
import {
  chasePct,
  hunterSpeed,
  LOSE_TICKS,
  pickWanderRoute,
  recruitAround,
  SHOUT_TICKS,
  type Hunter,
} from '../../src/core/enemy';
import { neighbours, samePoint } from '../../src/core/grid';
import { openVents } from '../../src/core/lava';
import { loadMaze } from '../../src/core/maze';
import { createMazeSim, hunterWorld, isInSafeZone, tick, type MazeSim } from '../../src/core/mazeSim';
import { isMoving, placeAt } from '../../src/core/mover';
import { HERO_TILES_PER_TICK, NO_INPUT } from '../../src/core/player';
import { EXIT_AVOID_RADIUS, TICKS_PER_SECOND } from '../../src/core/tuning';
import { CAVE_BAT, makeMaze, press } from './testMazes';

function hunter(sim: MazeSim, index = 0): Hunter {
  const found = sim.hunters[index];
  if (!found) throw new Error(`no hunter ${index}`);
  return found;
}

function runTicks(sim: MazeSim, ticks: number): void {
  for (let i = 0; i < ticks; i++) tick(sim, NO_INPUT);
}

// Two corridors joined only at the far right end. Straight across the wall
// is 2 tiles; walking round is much further.
const TWO_CORRIDORS = [
  '#############',
  '#S..........#',
  '###########.#',
  '#X..........#',
  '#############',
];

describe('chase speed', () => {
  it('starts at chaseStartPct, ramps by chaseRampPerSec and stops at the cap', () => {
    expect(chasePct(CAVE_BAT, 0)).toBe(75);
    expect(chasePct(CAVE_BAT, 1 * TICKS_PER_SECOND)).toBeCloseTo(78);
    expect(chasePct(CAVE_BAT, 5 * TICKS_PER_SECOND)).toBe(90);
    expect(chasePct(CAVE_BAT, 100 * TICKS_PER_SECOND)).toBe(90);
  });

  it('is always slower than the hero, so a chase can be escaped', () => {
    const bat = hunter(createMazeSim(makeMaze(TWO_CORRIDORS, [{ x: 8, y: 1 }]), CAVE_BAT, 1, 1));
    bat.state = 'chase';
    for (let t = 0; t < 60 * TICKS_PER_SECOND; t += 30) {
      bat.chaseTicks = t;
      expect(hunterSpeed(bat, CAVE_BAT)).toBeLessThan(HERO_TILES_PER_TICK);
    }
  });
});

describe('detecting and shouting', () => {
  it('spots the hero within detectRadius BFS steps, shouts for 0.4 s, then chases', () => {
    const maze = makeMaze(['###################', '#S...............X#', '###################'], [{ x: 12, y: 1 }]);
    const sim = createMazeSim(maze, CAVE_BAT, 1, 1);
    placeAt(sim.hero, { x: 8, y: 1 }); // 4 steps away; the Cave Bat sees 5

    const events = tick(sim, NO_INPUT);
    expect(events).toContainEqual(expect.objectContaining({ type: 'shout', hunterId: 'a' }));
    expect(hunter(sim).state).toBe('shout');
    runTicks(sim, SHOUT_TICKS - 1);
    expect(hunter(sim).state).toBe('shout');
    runTicks(sim, 1);
    expect(hunter(sim).state).toBe('chase');
  });

  it("can't see through walls: straight-line distance doesn't count", () => {
    const maze = makeMaze(
      ['###########', '#S........#', '#########.#', '#X........#', '###########'],
      [{ x: 6, y: 3 }],
    );
    const sim = createMazeSim(maze, CAVE_BAT, 1, 1);
    placeAt(sim.hero, { x: 6, y: 1 }); // 2 tiles away through the wall, 8 steps round it
    tick(sim, NO_INPUT);
    expect(hunter(sim).state).toBe('wander');

    const control = createMazeSim(maze, CAVE_BAT, 1, 1);
    placeAt(control.hero, { x: 9, y: 1 }); // 5 steps round the corner: in range
    tick(control, NO_INPUT);
    expect(hunter(control).state).toBe('shout');
  });

  it('recruits hunters within shoutRadius BFS steps of the shouter, not in a straight line', () => {
    // a shouts from (6,1). b at (6,3) is 2 tiles away through the wall but 12
    // steps round it: not recruited. c at (10,3) is 8 steps away: recruited.
    const maze = makeMaze(TWO_CORRIDORS, [
      { x: 6, y: 1 },
      { x: 6, y: 3 },
      { x: 10, y: 3 },
    ]);
    const sim = createMazeSim(maze, CAVE_BAT, 1, 3);
    const recruited = recruitAround(hunter(sim, 0), sim.hunters, hunterWorld(sim));
    expect(recruited).toEqual(['c']);
    expect(hunter(sim, 1).state).toBe('wander');
    expect(hunter(sim, 2).state).toBe('chase'); // straight to chase: recruits don't shout
  });

  it('reports the recruits in the shout event', () => {
    const maze = makeMaze(TWO_CORRIDORS, [
      { x: 6, y: 1 },
      { x: 6, y: 3 },
      { x: 10, y: 3 },
    ]);
    const sim = createMazeSim(maze, CAVE_BAT, 1, 3);
    placeAt(sim.hero, { x: 7, y: 1 }); // only a can see the hero
    const events = tick(sim, NO_INPUT);
    expect(events.filter((event) => event.type === 'shout')).toEqual([
      { type: 'shout', hunterId: 'a', at: { x: 6, y: 1 }, recruited: ['c'] },
    ]);
  });
});

describe('losing the hero', () => {
  it('chases for 3 s without tracking the hero, then searches the last-seen tile, then wanders', () => {
    const row = `#S${'.'.repeat(41)}X#`;
    const maze = makeMaze([`#`.repeat(row.length), row, `#`.repeat(row.length)], [{ x: 5, y: 1 }]);
    const sim = createMazeSim(maze, CAVE_BAT, 1, 1);
    const bat = hunter(sim);
    // The hero stays at the entry, inside the safe zone, where hunters can't track them.
    bat.state = 'chase';
    bat.lastSeen = { x: 40, y: 1 };

    runTicks(sim, LOSE_TICKS - 1);
    expect(bat.state).toBe('chase');
    runTicks(sim, 1);
    expect(bat.state).toBe('search');
    expect(bat.from.x).toBeLessThan(40); // still on the way

    runTicks(sim, 10 * TICKS_PER_SECOND);
    expect(bat.state).toBe('wander');
    expect(bat.lastSeen).toBeNull();
  });
});

describe('the safe zone', () => {
  it('is never entered, even by a chaser right behind the hero', () => {
    const maze = makeMaze(['###################', '#S...............X#', '###################'], [{ x: 12, y: 1 }]);
    const sim = createMazeSim(maze, CAVE_BAT, 1, 1);
    placeAt(sim.hero, { x: 5, y: 1 }); // one step outside the safe zone (x <= 4)
    hunter(sim).state = 'chase';
    hunter(sim).lastSeen = { x: 5, y: 1 };
    tick(sim, press('left'));
    for (let i = 0; i < 600; i++) {
      tick(sim, i < 30 ? press('left') : NO_INPUT);
      expect(isInSafeZone(maze, hunter(sim).from)).toBe(false);
      expect(isInSafeZone(maze, hunter(sim).to)).toBe(false);
    }
    expect(sim.hero.hearts).toBe(3);
  });

  it('is never entered by wandering hunters in Mossy Entrance', () => {
    const maze = loadMaze(mossyEntrance);
    const sim = createMazeSim(maze, CAVE_BAT, 7, 4);
    for (let i = 0; i < 3000; i++) {
      tick(sim, NO_INPUT);
      for (const bat of sim.hunters) {
        expect(isInSafeZone(maze, bat.from)).toBe(false);
        expect(isInSafeZone(maze, bat.to)).toBe(false);
      }
    }
  });
});

describe('wandering', () => {
  it('never turns straight back, except out of a dead end', () => {
    const maze = loadMaze(mossyEntrance);
    const sim = createMazeSim(maze, CAVE_BAT, 3, 4);
    const world = hunterWorld(sim);
    for (let i = 0; i < 3000; i++) {
      tick(sim, NO_INPUT); // the hero waits in the safe zone, so every hunter just wanders
      for (const bat of sim.hunters) {
        if (bat.state !== 'wander' || !isMoving(bat) || !bat.previous || !samePoint(bat.to, bat.previous)) continue;
        const ways = neighbours(maze.grid, bat.from).filter(world.canWalk);
        expect(ways).toHaveLength(1); // turning back is only allowed in a dead end
      }
    }
  });

  it(`never picks a destination within ${EXIT_AVOID_RADIUS} steps of the exit`, () => {
    const maze = loadMaze(mossyEntrance);
    const sim = createMazeSim(maze, CAVE_BAT, 11, 1);
    const bat = hunter(sim);
    const world = hunterWorld(sim);
    for (let i = 0; i < 300; i++) {
      const route = pickWanderRoute(bat, world);
      const end = route[route.length - 1];
      if (!end) throw new Error('no route');
      expect(distanceAt(maze.grid, maze.distanceFromExit, end)).toBeGreaterThan(EXIT_AVOID_RADIUS);
      placeAt(bat, end);
      bat.previous = null;
    }
  });
});

describe('lava', () => {
  it('makes a nearby hunter step away from it', () => {
    const maze = makeMaze(['###################', '#S...............X#', '###################'], [{ x: 10, y: 1 }]);
    const sim = createMazeSim(maze, CAVE_BAT, 1, 1);
    openVents(sim.lava, maze.grid, [{ x: 13, y: 1 }]); // 3 steps to the right of the bat
    tick(sim, NO_INPUT);
    expect(hunter(sim).to).toEqual({ x: 9, y: 1 });
  });
});
