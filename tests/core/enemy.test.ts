import { describe, expect, it } from 'vitest';
import floodedTunnels from '../../src/data/mazes/flooded-tunnels.json';
import mossyEntrance from '../../src/data/mazes/mossy-entrance.json';
import { distanceAt } from '../../src/core/bfs';
import {
  chasePct,
  hunterSpeed,
  LOSE_TICKS,
  loseRadius,
  MAX_CHASE_TICKS,
  pickWanderRoute,
  POST_CATCH_COOLDOWN_TICKS,
  recruitAround,
  SHOUT_TICKS,
  STAMINA_COOLDOWN_TICKS,
  type EnemyType,
  type Hunter,
} from '../../src/core/enemy';
import { neighbours, samePoint, tileAt, type Point } from '../../src/core/grid';
import { openVents } from '../../src/core/lava';
import { loadMaze } from '../../src/core/maze';
import { createMazeSim, hunterWorld, isInHomeRange, isInSafeZone, tick, type MazeSim } from '../../src/core/mazeSim';
import { currentTile, isMoving, placeAt } from '../../src/core/mover';
import { HERO_TILES_PER_TICK, NO_INPUT } from '../../src/core/player';
import {
  AMPHIBIOUS_HOME_RANGE,
  AMPHIBIOUS_LAND_SPEED,
  COOLDOWN_MIN_ENTRY_DISTANCE,
  EXIT_AVOID_RADIUS,
  TICKS_PER_SECOND,
} from '../../src/core/tuning';
import { CAVE_BAT, CAVE_EEL, makeMaze, press } from './testMazes';

function hunter(sim: MazeSim, index = 0): Hunter {
  const found = sim.hunters[index];
  if (!found) throw new Error(`no hunter ${index}`);
  return found;
}

function runTicks(sim: MazeSim, ticks: number): void {
  for (let i = 0; i < ticks; i++) tick(sim, NO_INPUT);
}

/** Runs ticks and counts the shouts, so a test can check a hunter stayed quiet. */
function countShouts(sim: MazeSim, ticks: number): number {
  let shouts = 0;
  for (let i = 0; i < ticks; i++) {
    shouts += tick(sim, NO_INPUT).filter((event) => event.type === 'shout').length;
  }
  return shouts;
}

// The entry's safe zone is x <= 4. Wander destinations avoid x >= 14 (near the exit).
const CORRIDOR = ['###################', '#S...............X#', '###################'];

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
    // Cave Bat: 75%, +2% a second, capped at 85% (reached after 5 s).
    expect(chasePct(CAVE_BAT, 0)).toBe(75);
    expect(chasePct(CAVE_BAT, 1 * TICKS_PER_SECOND)).toBeCloseTo(77);
    expect(chasePct(CAVE_BAT, 5 * TICKS_PER_SECOND)).toBe(85);
    expect(chasePct(CAVE_BAT, 100 * TICKS_PER_SECOND)).toBe(85);
  });

  it('is always slower than the hero, so a chase can be escaped', () => {
    const bat = hunter(createMazeSim(makeMaze(TWO_CORRIDORS, [{ x: 8, y: 1 }]), CAVE_BAT, 1, 1));
    bat.state = 'chase';
    for (let t = 0; t < 60 * TICKS_PER_SECOND; t += 30) {
      bat.chaseTicks = t;
      expect(hunterSpeed(bat, CAVE_BAT, false)).toBeLessThan(HERO_TILES_PER_TICK);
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
  // A bat that chases at 0% speed: it never closes the gap, so the distance stays exactly where the test puts it.
  const STILL_CHASER: EnemyType = { ...CAVE_BAT, chaseStartPct: 0, chaseCapPct: 0, chaseRampPerSec: 0 };

  function chasingFrom(x: number): MazeSim {
    const sim = createMazeSim(makeMaze(CORRIDOR, [{ x, y: 1 }]), STILL_CHASER, 1, 1);
    placeAt(sim.hero, { x: 5, y: 1 }); // just outside the safe zone
    hunter(sim).state = 'chase';
    hunter(sim).lastSeen = { x: 5, y: 1 };
    return sim;
  }

  it('keeps chasing while the hero is within detectRadius + 3 BFS steps', () => {
    expect(loseRadius(CAVE_BAT)).toBe(8);
    const sim = chasingFrom(13); // 8 steps from the hero
    runTicks(sim, 2 * LOSE_TICKS);
    expect(hunter(sim).state).toBe('chase');
  });

  it('gives up once the hero has been more than detectRadius + 3 steps away for 2 s', () => {
    const sim = chasingFrom(14); // 9 steps from the hero
    runTicks(sim, LOSE_TICKS - 1);
    expect(hunter(sim).state).toBe('chase');
    runTicks(sim, 1);
    expect(LOSE_TICKS).toBe(2 * TICKS_PER_SECOND);
    expect(hunter(sim).state).toBe('search');
    expect(hunter(sim).cooldownTicks).toBe(0); // losing the hero brings no cooldown
  });

  it('chases for 2 s without tracking the hero, then searches the last-seen tile, then wanders', () => {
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

describe('chase stamina', () => {
  it('ends a chase after 8 s even when the hero is close, then 3 s without detecting', () => {
    const sim = createMazeSim(makeMaze(CORRIDOR, [{ x: 12, y: 1 }]), CAVE_BAT, 1, 1);
    placeAt(sim.hero, { x: 8, y: 1 });
    sim.hero.invulnerableTicks = 1_000_000; // the bat can sit on the hero without a catch
    const bat = hunter(sim);
    bat.state = 'chase';
    bat.lastSeen = { x: 8, y: 1 };

    runTicks(sim, MAX_CHASE_TICKS - 1);
    expect(bat.state).toBe('chase');
    runTicks(sim, 1);
    expect(MAX_CHASE_TICKS).toBe(8 * TICKS_PER_SECOND);
    // It gives up and searches the last-seen tile; it is already standing on
    // it, so the search ends in the same tick and it wanders.
    expect(bat.state).toBe('wander');
    expect(bat.cooldownTicks).toBe(STAMINA_COOLDOWN_TICKS);

    // Every wander tile here (x 5 to 13) is within the bat's detectRadius of the
    // hero, so only the cooldown keeps it quiet...
    expect(countShouts(sim, STAMINA_COOLDOWN_TICKS - 1)).toBe(0);
    // ...and once it is over, it spots the hero at its next tile.
    expect(countShouts(sim, 30)).toBe(1);
  });
});

describe('cooldown', () => {
  it("can't detect the hero for 4 s, wanders only to tiles at least 8 steps from the entry, then wanders as usual", () => {
    const sim = createMazeSim(makeMaze(CORRIDOR, [{ x: 12, y: 1 }]), CAVE_BAT, 1, 1);
    placeAt(sim.hero, { x: 10, y: 1 });
    sim.hero.invulnerableTicks = 1_000_000;
    const bat = hunter(sim);
    bat.state = 'cooldown';
    bat.cooldownTicks = POST_CATCH_COOLDOWN_TICKS;

    for (let i = 0; i < POST_CATCH_COOLDOWN_TICKS - 1; i++) {
      expect(tick(sim, NO_INPUT).some((event) => event.type === 'shout')).toBe(false);
      expect(bat.state).toBe('cooldown');
      const destination = bat.route[bat.route.length - 1];
      if (destination) {
        expect(distanceAt(sim.maze.grid, sim.maze.distanceFromStart, destination)).toBeGreaterThanOrEqual(
          COOLDOWN_MIN_ENTRY_DISTANCE,
        );
      }
    }
    runTicks(sim, 1);
    expect(POST_CATCH_COOLDOWN_TICKS).toBe(4 * TICKS_PER_SECOND);
    expect(bat.state).toBe('wander');
    expect(countShouts(sim, 30)).toBe(1); // back to normal: it sees the hero again
  });

  it('hunters cooling down ignore shouts', () => {
    // a shouts from (6,1); c at (10,3) is 8 steps away, inside the shout radius.
    const maze = makeMaze(TWO_CORRIDORS, [
      { x: 6, y: 1 },
      { x: 6, y: 3 },
      { x: 10, y: 3 },
    ]);

    const afterCatch = createMazeSim(maze, CAVE_BAT, 1, 3);
    hunter(afterCatch, 2).state = 'cooldown';
    hunter(afterCatch, 2).cooldownTicks = POST_CATCH_COOLDOWN_TICKS;
    expect(recruitAround(hunter(afterCatch, 0), afterCatch.hunters, hunterWorld(afterCatch))).toEqual([]);
    expect(hunter(afterCatch, 2).state).toBe('cooldown');

    const outOfStamina = createMazeSim(maze, CAVE_BAT, 1, 3);
    hunter(outOfStamina, 2).state = 'search';
    hunter(outOfStamina, 2).cooldownTicks = STAMINA_COOLDOWN_TICKS;
    expect(recruitAround(hunter(outOfStamina, 0), outOfStamina.hunters, hunterWorld(outOfStamina))).toEqual([]);
    expect(hunter(outOfStamina, 2).state).toBe('search');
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

  it(`can be told to keep at least ${COOLDOWN_MIN_ENTRY_DISTANCE} steps from the entry (cooldown wandering)`, () => {
    const maze = loadMaze(mossyEntrance);
    const sim = createMazeSim(maze, CAVE_BAT, 13, 1);
    const bat = hunter(sim);
    const world = hunterWorld(sim);
    for (let i = 0; i < 300; i++) {
      const route = pickWanderRoute(bat, world, COOLDOWN_MIN_ENTRY_DISTANCE);
      const end = route[route.length - 1];
      if (!end) throw new Error('no route');
      expect(distanceAt(maze.grid, maze.distanceFromStart, end)).toBeGreaterThanOrEqual(COOLDOWN_MIN_ENTRY_DISTANCE);
      placeAt(bat, end);
      bat.previous = null;
    }
  });
});

describe('amphibious hunters (the Cave Eel)', () => {
  // Water at x 10–17, dry land on both sides. The eel's home range (water, or
  // land within 3 steps of it) is x 7–20. The safe zone is x <= 4.
  const RIVER = ['##############################', '#S........~~~~~~~~..........X#', '##############################'];
  const onWater = (sim: MazeSim, point: Point): boolean => tileAt(sim.maze.grid, point) === 'water';

  it('sees a hero on dry land and catches them there', () => {
    const sim = createMazeSim(makeMaze(RIVER, [{ x: 11, y: 1 }]), CAVE_EEL, 1, 1);
    placeAt(sim.hero, { x: 7, y: 1 }); // dry land, 4 steps from the eel; it sees 5
    expect(countShouts(sim, 1)).toBe(1);
    runTicks(sim, 5 * TICKS_PER_SECOND); // the hero just stands there
    expect(sim.hero.hearts).toBe(2);
  });

  it('chases a hero out of the water onto land, at 0.75 of its water speed there', () => {
    expect(AMPHIBIOUS_LAND_SPEED).toBe(0.75);
    // The real eel's 80% start without the ramp, so its speed only changes with
    // the tile; and a longer lose distance, so the chase can start far away.
    const steadyEel: EnemyType = {
      ...CAVE_EEL,
      chaseCapPct: CAVE_EEL.chaseStartPct,
      chaseRampPerSec: 0,
      detectRadius: 10,
    };
    const sim = createMazeSim(makeMaze(RIVER, [{ x: 17, y: 1 }]), steadyEel, 1, 1);
    placeAt(sim.hero, { x: 5, y: 1 }); // dry land, just outside the safe zone
    const eel = hunter(sim);
    eel.state = 'chase';
    eel.lastSeen = { x: 5, y: 1 };

    // The tick on which the eel first counts as standing on each column.
    const reached = new Map<number, number>();
    for (let t = 0; t < 10 * TICKS_PER_SECOND && !reached.has(6); t++) {
      tick(sim, NO_INPUT);
      const x = currentTile(eel).x;
      if (!reached.has(x)) reached.set(x, t);
    }
    const reachedAt = (x: number): number => {
      const at = reached.get(x);
      if (at === undefined) throw new Error(`the eel never reached x ${x}`);
      return at;
    };
    expect(eel.state).toBe('chase');
    const threeWaterTiles = reachedAt(13) - reachedAt(16); // standing on 16, 15, 14: all water
    const threeLandTiles = reachedAt(6) - reachedAt(9); // standing on 9, 8, 7: all land
    expect(Math.abs(threeLandTiles - threeWaterTiles / AMPHIBIOUS_LAND_SPEED)).toBeLessThanOrEqual(1);

    // The same factor applies to the wander pace, and land hunters ignore it.
    eel.state = 'wander';
    expect(hunterSpeed(eel, CAVE_EEL, true)).toBeCloseTo(AMPHIBIOUS_LAND_SPEED * hunterSpeed(eel, CAVE_EEL, false));
    expect(hunterSpeed(eel, CAVE_BAT, true)).toBe(hunterSpeed(eel, CAVE_BAT, false));
  });

  it('gives up on a hero who escapes, without searching far from the water, and goes home', () => {
    const sim = createMazeSim(makeMaze(RIVER, [{ x: 12, y: 1 }]), CAVE_EEL, 1, 1);
    // The hero has fled into the safe zone. The eel last saw them on dry land
    // at x 5, outside its home range.
    placeAt(sim.hero, { x: 2, y: 1 });
    const eel = hunter(sim);
    eel.state = 'chase';
    eel.lastSeen = { x: 5, y: 1 };

    let furthestWest = eel.from.x;
    for (let i = 0; i < LOSE_TICKS; i++) {
      tick(sim, NO_INPUT);
      furthestWest = Math.min(furthestWest, currentTile(eel).x);
    }
    expect(furthestWest).toBeLessThan(7); // it chased the hero out of its home range
    expect(eel.state).toBe('wander'); // no search: x 5 is too far from the water
    expect(eel.lastSeen).toBeNull();

    runTicks(sim, 2 * TICKS_PER_SECOND);
    expect(isInHomeRange(sim, currentTile(eel))).toBe(true);
  });

  it('wanders only within its home range: the water and the land up to 3 steps from it', () => {
    const sim = createMazeSim(makeMaze(RIVER, [{ x: 12, y: 1 }]), CAVE_EEL, 5, 1);
    expect(AMPHIBIOUS_HOME_RANGE).toBe(3);
    expect([6, 7, 20, 21].map((x) => isInHomeRange(sim, { x, y: 1 }))).toEqual([false, true, true, false]);

    let ticksOnLand = 0;
    for (let i = 0; i < 3000; i++) {
      tick(sim, NO_INPUT); // the hero waits at the entry
      const here = currentTile(hunter(sim));
      expect(isInHomeRange(sim, here)).toBe(true);
      if (!onWater(sim, here)) ticksOnLand += 1;
    }
    expect(ticksOnLand).toBeGreaterThan(0); // it does climb out
  });

  it('stays in its home range in Flooded Tunnels, where the river only meets land at its bends', () => {
    // Between two bends, the shortest way often runs overland, far from the
    // water: wandering eels must take the river instead.
    const sim = createMazeSim(loadMaze(floodedTunnels), CAVE_EEL, 3, 6);
    let ticksOnLand = 0;
    for (let i = 0; i < 60 * TICKS_PER_SECOND; i++) {
      tick(sim, NO_INPUT); // the hero waits at the entry
      for (const eel of sim.hunters) {
        const here = currentTile(eel);
        expect(isInHomeRange(sim, here)).toBe(true);
        if (!onWater(sim, here)) ticksOnLand += 1;
      }
    }
    expect(ticksOnLand).toBeGreaterThan(0);
  });

  it('keeps cooldown wandering in its home range too', () => {
    const sim = createMazeSim(loadMaze(floodedTunnels), CAVE_EEL, 3, 1);
    const eel = hunter(sim);
    const world = hunterWorld(sim);
    for (let i = 0; i < 300; i++) {
      const route = pickWanderRoute(eel, world, COOLDOWN_MIN_ENTRY_DISTANCE);
      const end = route[route.length - 1];
      if (!end) throw new Error('no route');
      for (const step of route) expect(isInHomeRange(sim, step)).toBe(true);
      expect(distanceAt(sim.maze.grid, sim.maze.distanceFromStart, end)).toBeGreaterThanOrEqual(COOLDOWN_MIN_ENTRY_DISTANCE);
      placeAt(eel, end);
      eel.previous = null;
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
