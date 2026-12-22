import { describe, expect, it } from 'vitest';
import mossyEntrance from '../../src/data/mazes/mossy-entrance.json';
import { pathBetween } from '../../src/core/bfs';
import { DIRECTIONS, type Point } from '../../src/core/grid';
import { POST_CATCH_COOLDOWN_TICKS, type Hunter } from '../../src/core/enemy';
import { isLava, openVents } from '../../src/core/lava';
import { isOpenTile, loadMaze } from '../../src/core/maze';
import {
  createMazeSim,
  INVULNERABLE_TICKS,
  secondsLeft,
  setTimeLeft,
  tick,
  type MazeSim,
  type SimEvent,
} from '../../src/core/mazeSim';
import { placeAt } from '../../src/core/mover';
import { NO_INPUT, type MoveInput } from '../../src/core/player';
import { createRandom, nextInt, pickOne } from '../../src/core/random';
import { STARTING_HEARTS, TICKS_PER_SECOND } from '../../src/core/tuning';
import { CAVE_BAT, followRoute, hold, makeMaze } from './testMazes';

const CORRIDOR = ['###################', '#S...............X#', '###################'];
// The exit at (17,1) has a second way in, from below at (17,2).
const CORRIDOR_WITH_SIDE_DOOR = [
  '###################',
  '#S...............X#',
  '#################.#',
  '###################',
];

function firstHunter(sim: MazeSim): Hunter {
  const found = sim.hunters[0];
  if (!found) throw new Error('no hunter');
  return found;
}

/** Puts a hunter somewhere and makes it hold still (shouting) for the rest of the test. */
function freezeHunter(hunter: Hunter, from: Point, to: Point = from, progress = 0): void {
  hunter.from = from;
  hunter.to = to;
  hunter.progress = progress;
  hunter.state = 'shout';
  hunter.shoutTicksLeft = 1_000_000;
}

/** Puts the hero partway through a step. */
function heroMidStep(sim: MazeSim, from: Point, to: Point, progress: number): void {
  sim.hero.from = from;
  sim.hero.to = to;
  sim.hero.progress = progress;
}

function runUntil(sim: MazeSim, input: (sim: MazeSim) => MoveInput, maxTicks: number, stop: (events: SimEvent[]) => boolean): SimEvent[] {
  for (let i = 0; i < maxTicks; i++) {
    const events = tick(sim, input(sim));
    if (stop(events)) return events;
  }
  throw new Error(`nothing happened within ${maxTicks} ticks`);
}

describe('timer and lava', () => {
  const maze = makeMaze(['###################', '#S.......V.......X#', '###################'], [], 1);

  it('counts down one tick at a time, then opens the vents at 0', () => {
    const sim = createMazeSim(maze, CAVE_BAT, 1, 0);
    expect(secondsLeft(sim)).toBe(1);
    for (let i = 0; i < TICKS_PER_SECOND - 1; i++) expect(tick(sim, NO_INPUT)).toEqual([]);
    expect(isLava(sim.lava, maze.grid, { x: 9, y: 1 })).toBe(false);
    expect(sim.lavaStartTick).toBeNull();
    expect(tick(sim, NO_INPUT)).toEqual([{ type: 'lavaStarted' }]);
    expect(isLava(sim.lava, maze.grid, { x: 9, y: 1 })).toBe(true);
    expect(secondsLeft(sim)).toBe(0);
    expect(sim.lavaStartTick).toBe(TICKS_PER_SECOND); // for the dev readout: "lava at 00:01"
  });

  it('measures how close the lava came to the hero, for the playtest notes', () => {
    const sim = createMazeSim(maze, CAVE_BAT, 1, 0);
    expect(sim.closestLava).toBeNull();
    for (let i = 0; i < TICKS_PER_SECOND; i++) tick(sim, NO_INPUT);
    expect(sim.closestLava).toBe(8); // vent at x = 9, hero at x = 1
  });

  it('DEV key 4: setTimeLeft() sets the timer, but not once the lava is out', () => {
    const sim = createMazeSim(makeMaze(CORRIDOR, [], 60), CAVE_BAT, 1, 0);
    for (let i = 0; i < 2 * TICKS_PER_SECOND; i++) tick(sim, NO_INPUT);
    setTimeLeft(sim, 5);
    expect(sim.ticksLeft).toBe(5 * TICKS_PER_SECOND);
    for (let i = 0; i < 5 * TICKS_PER_SECOND; i++) tick(sim, NO_INPUT);
    expect(sim.lava.started).toBe(true);
    expect(sim.lavaStartTick).toBe(7 * TICKS_PER_SECOND); // 2 s played + 5 s: elapsed time, not the timer

    setTimeLeft(sim, 5);
    expect(sim.ticksLeft).toBe(0);
  });

  it("reports a 'bumped' event when a fresh press hits a wall (the hero's rules are in player.test.ts)", () => {
    const sim = createMazeSim(makeMaze(CORRIDOR), CAVE_BAT, 1, 0);
    expect(tick(sim, { pressed: ['up'], held: ['up'] })).toContainEqual({ type: 'bumped' });
    expect(tick(sim, hold('up'))).not.toContainEqual({ type: 'bumped' });
  });
});

describe('hearts', () => {
  it('a touch costs one heart and sends the hero back to the entry; the timer and the steps keep going', () => {
    const sim = createMazeSim(makeMaze(CORRIDOR, [{ x: 13, y: 1 }]), CAVE_BAT, 1, 1);
    placeAt(sim.hero, { x: 6, y: 1 });
    const events = runUntil(sim, () => hold('right'), 600, (e) => e.some((event) => event.type === 'heartLost'));

    expect(events).toContainEqual({ type: 'heartLost', heartsLeft: STARTING_HEARTS - 1 });
    expect(sim.hero.hearts).toBe(STARTING_HEARTS - 1);
    expect(sim.hero.from).toEqual(sim.maze.start);
    expect(sim.hero.to).toEqual(sim.maze.start);
    expect(sim.hero.invulnerableTicks).toBe(INVULNERABLE_TICKS);
    expect(sim.status).toBe('playing');

    const stepsWhenCaught = sim.hero.steps;
    const ticksLeftWhenCaught = sim.ticksLeft;
    expect(stepsWhenCaught).toBeGreaterThan(0);
    tick(sim, hold('right'));
    expect(sim.ticksLeft).toBe(ticksLeftWhenCaught - 1);
    expect(sim.hero.steps).toBe(stepsWhenCaught + 1); // counting on from where it was
  });

  it(`can't lose another heart for ${INVULNERABLE_TICKS} ticks (1.5 s) after a touch`, () => {
    const sim = createMazeSim(makeMaze(CORRIDOR, [{ x: 13, y: 1 }]), CAVE_BAT, 1, 1);
    placeAt(sim.hero, { x: 8, y: 1 });
    sim.hero.invulnerableTicks = INVULNERABLE_TICKS;
    freezeHunter(firstHunter(sim), { x: 8, y: 1 });
    for (let i = 0; i < INVULNERABLE_TICKS - 1; i++) tick(sim, NO_INPUT);
    expect(sim.hero.hearts).toBe(STARTING_HEARTS);
    tick(sim, NO_INPUT);
    expect(sim.hero.hearts).toBe(STARTING_HEARTS - 1);
  });

  it('losing the last heart ends the maze: CAUGHT', () => {
    const sim = createMazeSim(makeMaze(CORRIDOR, [{ x: 13, y: 1 }]), CAVE_BAT, 1, 1);
    placeAt(sim.hero, { x: 8, y: 1 });
    sim.hero.hearts = 1;
    freezeHunter(firstHunter(sim), { x: 8, y: 1 });
    expect(tick(sim, NO_INPUT)).toEqual([{ type: 'heartLost', heartsLeft: 0 }, { type: 'caught' }]);
    expect(sim.status).toBe('caught');
  });

  it('catches a head-on meeting (both moving towards each other)', () => {
    const sim = createMazeSim(makeMaze(CORRIDOR, [{ x: 14, y: 1 }]), CAVE_BAT, 1, 1);
    placeAt(sim.hero, { x: 6, y: 1 });
    const bat = firstHunter(sim);
    bat.state = 'chase';
    bat.lastSeen = { x: 6, y: 1 };
    runUntil(sim, () => hold('right'), 200, (e) => e.some((event) => event.type === 'heartLost'));
    expect(sim.hero.hearts).toBe(STARTING_HEARTS - 1);
  });
});

describe('hunters after a catch', () => {
  it('every hunter shouting, chasing or searching forgets the hero and cools down for 4 s; wanderers carry on', () => {
    // a touches the hero; b chases, c searches, d wanders, all too far away to see the hero.
    const sim = createMazeSim(
      makeMaze(CORRIDOR, [
        { x: 8, y: 1 },
        { x: 14, y: 1 },
        { x: 15, y: 1 },
        { x: 16, y: 1 },
      ]),
      CAVE_BAT,
      1,
      4,
    );
    const [a, b, c, d] = sim.hunters;
    if (!a || !b || !c || !d) throw new Error('expected four hunters');
    placeAt(sim.hero, { x: 8, y: 1 });
    freezeHunter(a, { x: 8, y: 1 }); // shouting
    b.state = 'chase';
    b.lastSeen = { x: 8, y: 1 };
    c.state = 'search';
    c.lastSeen = { x: 10, y: 1 };

    expect(tick(sim, NO_INPUT)).toEqual([{ type: 'heartLost', heartsLeft: STARTING_HEARTS - 1 }]);
    for (const hunter of [a, b, c]) {
      expect(hunter.state).toBe('cooldown');
      expect(hunter.cooldownTicks).toBe(POST_CATCH_COOLDOWN_TICKS);
      expect(hunter.lastSeen).toBeNull();
    }
    expect(d.state).toBe('wander');
    expect(d.cooldownTicks).toBe(0);

    for (let i = 0; i < POST_CATCH_COOLDOWN_TICKS - 1; i++) tick(sim, NO_INPUT);
    expect([a.state, b.state, c.state]).toEqual(['cooldown', 'cooldown', 'cooldown']);
    tick(sim, NO_INPUT);
    expect([a.state, b.state, c.state]).toEqual(['wander', 'wander', 'wander']);
  });
});

describe('respawning after a catch', () => {
  // The entry S at (1,2) has two open neighbours: up (1,1) and right (2,2).
  const ENTRY_ROOM = ['#######', '#.....#', '#S...X#', '#######'];

  /** A sim where the hero is caught this tick, with lava already on the given tiles. */
  function caughtWithLavaOn(tiles: Point[], hearts = STARTING_HEARTS): MazeSim {
    const sim = createMazeSim(makeMaze(ENTRY_ROOM, [{ x: 3, y: 1 }]), CAVE_BAT, 1, 1);
    openVents(sim.lava, sim.maze.grid, tiles); // the timer is still running, so it doesn't spread
    placeAt(sim.hero, { x: 4, y: 1 });
    sim.hero.hearts = hearts;
    freezeHunter(firstHunter(sim), { x: 4, y: 1 });
    return sim;
  }

  it('comes back at the entry when the entry is not lava', () => {
    const sim = caughtWithLavaOn([{ x: 3, y: 2 }]);
    expect(tick(sim, NO_INPUT)).toEqual([{ type: 'heartLost', heartsLeft: STARTING_HEARTS - 1 }]);
    expect(sim.hero.from).toEqual(sim.maze.start);
    expect(sim.hero.invulnerableTicks).toBe(INVULNERABLE_TICKS);
  });

  it('comes back on the nearest lava-free tile when lava has the entry, ties in the order up, right, down, left', () => {
    // Up (1,1) and right (2,2) are both one step away: up comes first.
    const sim = caughtWithLavaOn([{ x: 1, y: 2 }]);
    expect(tick(sim, NO_INPUT)).toEqual([{ type: 'heartLost', heartsLeft: STARTING_HEARTS - 1 }]);
    expect(sim.status).toBe('playing');
    expect(sim.hero.from).toEqual({ x: 1, y: 1 });
    expect(sim.hero.to).toEqual({ x: 1, y: 1 });
    expect(sim.hero.invulnerableTicks).toBe(INVULNERABLE_TICKS);

    // With up taken by lava too, the next in line is right.
    const upAlsoLava = caughtWithLavaOn([
      { x: 1, y: 2 },
      { x: 1, y: 1 },
    ]);
    tick(upAlsoLava, NO_INPUT);
    expect(upAlsoLava.hero.from).toEqual({ x: 2, y: 2 });
    expect(upAlsoLava.hero.invulnerableTicks).toBe(INVULNERABLE_TICKS);
  });

  it('ends the run as BURNED when no lava-free tile can be reached from the entry', () => {
    // The entry and both its neighbours are lava. Lava-free tiles further on
    // (like (3,1)) don't count: the search never crosses lava.
    const sim = caughtWithLavaOn([
      { x: 1, y: 2 },
      { x: 1, y: 1 },
      { x: 2, y: 2 },
    ]);
    expect(tick(sim, NO_INPUT)).toEqual([{ type: 'heartLost', heartsLeft: STARTING_HEARTS - 1 }, { type: 'burned' }]);
    expect(sim.status).toBe('burned');
  });

  it('losing the last heart is still CAUGHT, wherever the lava is', () => {
    const sim = caughtWithLavaOn([{ x: 1, y: 2 }], 1);
    expect(tick(sim, NO_INPUT)).toEqual([{ type: 'heartLost', heartsLeft: 0 }, { type: 'caught' }]);
  });
});

describe('lava kills', () => {
  it('stepping onto lava is BURNED at once, whatever hearts are left', () => {
    const sim = createMazeSim(makeMaze(CORRIDOR), CAVE_BAT, 1, 0);
    placeAt(sim.hero, { x: 6, y: 1 });
    openVents(sim.lava, sim.maze.grid, [{ x: 8, y: 1 }]);
    const events = runUntil(sim, () => hold('right'), 200, (e) => e.length > 0);
    expect(events).toEqual([{ type: 'burned' }]);
    expect(sim.status).toBe('burned');
    expect(sim.hero.hearts).toBe(STARTING_HEARTS);
    expect(sim.closestLava).toBe(0);
  });

  it('burns a hunter the lava reaches', () => {
    const sim = createMazeSim(makeMaze(CORRIDOR, [{ x: 10, y: 1 }]), CAVE_BAT, 1, 1);
    freezeHunter(firstHunter(sim), { x: 10, y: 1 }); // stuck: it can't flee
    openVents(sim.lava, sim.maze.grid, [{ x: 11, y: 1 }]);
    sim.ticksLeft = 0;
    sim.lava.ticksToNextRing = 1;
    expect(tick(sim, NO_INPUT)).toContainEqual({ type: 'hunterBurned', hunterId: 'a' });
    expect(firstHunter(sim).alive).toBe(false);
  });
});

describe('collision order: lava, then the exit, then hunters', () => {
  it('reaching the exit in the same tick a hunter touches the hero counts as cleared', () => {
    const sim = createMazeSim(makeMaze(CORRIDOR, [{ x: 13, y: 1 }]), CAVE_BAT, 1, 1);
    // The hero is 45% of the way into the exit; the hunter waits on the exit.
    // This tick the hero crosses halfway (onto the exit) and comes within touching distance.
    heroMidStep(sim, { x: 16, y: 1 }, { x: 17, y: 1 }, 0.45);
    freezeHunter(firstHunter(sim), { x: 17, y: 1 });
    expect(tick(sim, NO_INPUT)).toEqual([{ type: 'cleared' }]);
    expect(sim.status).toBe('cleared');
    expect(sim.hero.hearts).toBe(STARTING_HEARTS);
  });

  it('the same touch on an ordinary tile costs a heart (control for the test above)', () => {
    const sim = createMazeSim(makeMaze(CORRIDOR, [{ x: 13, y: 1 }]), CAVE_BAT, 1, 1);
    heroMidStep(sim, { x: 10, y: 1 }, { x: 11, y: 1 }, 0.45);
    freezeHunter(firstHunter(sim), { x: 11, y: 1 });
    expect(tick(sim, NO_INPUT)).toEqual([{ type: 'heartLost', heartsLeft: STARTING_HEARTS - 1 }]);
  });

  it('lava comes before a hunter: stepping onto lava while touched is BURNED, not a lost heart', () => {
    const sim = createMazeSim(makeMaze(CORRIDOR, [{ x: 13, y: 1 }]), CAVE_BAT, 1, 1);
    openVents(sim.lava, sim.maze.grid, [{ x: 11, y: 1 }]);
    heroMidStep(sim, { x: 10, y: 1 }, { x: 11, y: 1 }, 0.45);
    // The hunter is right behind the hero, still counted on the safe tile (10,1).
    freezeHunter(firstHunter(sim), { x: 10, y: 1 }, { x: 11, y: 1 }, 0.2);
    expect(tick(sim, NO_INPUT)).toEqual([{ type: 'burned' }]);
    expect(sim.hero.hearts).toBe(STARTING_HEARTS);
  });

  it('the exit never becomes lava, so arriving as the lava reaches it still wins', () => {
    const sim = createMazeSim(makeMaze(CORRIDOR_WITH_SIDE_DOOR), CAVE_BAT, 1, 0);
    const exit = sim.maze.exit;
    // Lava sits just below the exit and spreads this very tick, as the hero steps in.
    openVents(sim.lava, sim.maze.grid, [{ x: 17, y: 2 }]);
    sim.ticksLeft = 0;
    sim.lava.ticksToNextRing = 1;
    heroMidStep(sim, { x: 16, y: 1 }, exit, 0.45);
    expect(tick(sim, NO_INPUT)).toEqual([{ type: 'cleared' }]);
    expect(isLava(sim.lava, sim.maze.grid, exit)).toBe(false);
  });
});

describe('a whole maze', () => {
  const maze = loadMaze(mossyEntrance);

  it('following the BFS shortest path clears Mossy Entrance in exactly shortestPath steps', () => {
    const sim = createMazeSim(maze, CAVE_BAT, 1, 0);
    const path = pathBetween(maze.grid, maze.start, maze.exit, (point) => isOpenTile(maze.grid, point));
    if (!path) throw new Error('no path');
    const route = [maze.start, ...path];
    runUntil(sim, (s) => followRoute(route, s.hero.to), 2000, (e) => e.length > 0);
    expect(sim.status).toBe('cleared');
    expect(sim.hero.steps).toBe(maze.shortestPath);
  });

  it('is fully deterministic: the same seed and inputs give the same run', () => {
    // A scripted "player": a new random direction every 20 ticks (its own seed).
    const script = createRandom(99);
    const inputs: MoveInput[] = [];
    for (let i = 0; i < 150; i++) {
      const direction = pickOne(script, DIRECTIONS);
      const tap = nextInt(script, 2) === 0;
      for (let t = 0; t < 20; t++) inputs.push(t === 0 || !tap ? { pressed: t === 0 ? [direction] : [], held: [direction] } : NO_INPUT);
    }

    const play = (seed: number): { sim: MazeSim; events: SimEvent[] } => {
      const sim = createMazeSim(maze, CAVE_BAT, seed, 4);
      const events: SimEvent[] = [];
      inputs.forEach((input, i) => {
        if (i === 600) setTimeLeft(sim, 5); // bring the lava in, like DEV key 4
        events.push(...tick(sim, input));
      });
      return { sim, events };
    };

    const first = play(2024);
    const second = play(2024);
    expect(JSON.stringify(second.sim)).toBe(JSON.stringify(first.sim));
    expect(second.events).toEqual(first.events);
    expect(first.events.length).toBeGreaterThan(0); // the run actually did something

    const otherSeed = play(2025);
    expect(JSON.stringify(otherSeed.sim.hunters)).not.toBe(JSON.stringify(first.sim.hunters));
  });

  it('does nothing more once the maze is over', () => {
    const sim = createMazeSim(maze, CAVE_BAT, 1, 0);
    sim.status = 'burned';
    expect(tick(sim, hold('right'))).toEqual([]);
    expect(sim.elapsedTicks).toBe(0);
  });
});
