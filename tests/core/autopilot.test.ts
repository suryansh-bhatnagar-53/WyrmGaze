import { describe, expect, it } from 'vitest';
import { autopilotDone, autopilotInput, createAutopilot, routeThrough } from '../../src/core/autopilot';
import { samePoint, type Point } from '../../src/core/grid';
import { isOpenTile } from '../../src/core/maze';
import { createMazeSim, tick } from '../../src/core/mazeSim';
import { currentTile } from '../../src/core/mover';
import { CAVE_BAT, makeMaze } from './testMazes';

// A corridor with a dead end going up at x = 4: the route goes in and back out.
const MAZE = makeMaze(['#########', '####.####', '#S.....X#', '#########']);
const open = (point: Point): boolean => isOpenTile(MAZE.grid, point);
const DEAD_END = { x: 4, y: 1 };

describe('autopilot', () => {
  it('routes through every stop in order, out of a dead end and back', () => {
    const route = routeThrough(MAZE.grid, [MAZE.start, DEAD_END, MAZE.exit], open);
    expect(route.map((p) => `${p.x},${p.y}`).join(' ')).toBe('1,2 2,2 3,2 4,2 4,1 4,2 5,2 6,2 7,2');
  });

  it('walks the route as a player would: the first step at once, then on without stopping', () => {
    const sim = createMazeSim(MAZE, CAVE_BAT, 1, 0);
    const pilot = createAutopilot(routeThrough(MAZE.grid, [MAZE.start, DEAD_END, MAZE.exit], open));
    tick(sim, autopilotInput(pilot, sim.hero));
    expect(sim.hero.steps).toBe(1); // a press, not a held key's 180 ms wait
    let visitedDeadEnd = false;
    while (sim.status === 'playing' && sim.elapsedTicks < 600) {
      tick(sim, autopilotInput(pilot, sim.hero));
      visitedDeadEnd ||= samePoint(currentTile(sim.hero), DEAD_END);
    }
    expect(sim.status).toBe('cleared');
    expect(visitedDeadEnd).toBe(true);
    expect(sim.hero.steps).toBe(8);
    // 8 steps at 140 ms (8.4 ticks each): no pause anywhere on the way.
    expect(sim.elapsedTicks).toBeLessThanOrEqual(Math.ceil(8 * 8.4) + 1);
    expect(autopilotDone(pilot)).toBe(true);
  });

  it('holds every key back while it may not start a step, and a step under way still finishes', () => {
    const sim = createMazeSim(MAZE, CAVE_BAT, 1, 0);
    const pilot = createAutopilot(routeThrough(MAZE.grid, [MAZE.start, MAZE.exit], open));
    tick(sim, autopilotInput(pilot, sim.hero));
    for (let i = 0; i < 30; i++) tick(sim, autopilotInput(pilot, sim.hero, false));
    expect(sim.hero.steps).toBe(1);
    expect(currentTile(sim.hero)).toEqual({ x: 2, y: 2 });
    tick(sim, autopilotInput(pilot, sim.hero));
    expect(sim.hero.steps).toBe(2);
  });
});
