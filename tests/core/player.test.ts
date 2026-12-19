import { describe, expect, it } from 'vitest';
import { parseGrid, tileAt, type Point } from '../../src/core/grid';
import { createHero, NO_INPUT, updateHero, type Hero, type MoveInput } from '../../src/core/player';
import { HERO_STEP_MS, TICK_MS } from '../../src/core/tuning';
import { hold, press } from './testMazes';

// A long corridor with one opening upwards at x = 5:
const grid = parseGrid([
  '##########################',
  '#####.####################',
  '#........................#',
  '##########################',
]);
const canEnter = (point: Point): boolean => tileAt(grid, point) !== 'wall';

function run(hero: Hero, input: MoveInput, ticks: number): void {
  for (let i = 0; i < ticks; i++) updateHero(hero, input, canEnter);
}

describe('hero movement', () => {
  it('moves exactly one tile for a quick tap', () => {
    const hero = createHero({ x: 1, y: 2 });
    updateHero(hero, press('right'), canEnter); // key goes down
    run(hero, hold('right'), 4); // held for ~80 ms
    run(hero, NO_INPUT, 30); // released
    expect(hero.from).toEqual({ x: 2, y: 2 });
    expect(hero.to).toEqual({ x: 2, y: 2 });
    expect(hero.steps).toBe(1);
  });

  it('takes one step time (140 ms) to cross a tile', () => {
    const hero = createHero({ x: 1, y: 2 });
    updateHero(hero, press('right'), canEnter);
    const ticksPerStep = Math.ceil(HERO_STEP_MS / TICK_MS); // 8.4 -> arrives on the 9th tick
    run(hero, NO_INPUT, ticksPerStep - 1);
    expect(hero.from).toEqual({ x: 1, y: 2 });
    run(hero, NO_INPUT, 1);
    expect(hero.from).toEqual({ x: 2, y: 2 });
  });

  it('keeps walking while a key is held, averaging one tile per step time', () => {
    const hero = createHero({ x: 1, y: 2 });
    updateHero(hero, press('right'), canEnter);
    run(hero, hold('right'), 30); // past the repeat delay
    const stepsBefore = hero.steps;
    run(hero, hold('right'), 84); // 84 ticks = 1400 ms = 10 step times
    expect(hero.steps - stepsBefore).toBe(10);
  });

  it('uses only the newest queued press, so inputs never skip tiles', () => {
    const hero = createHero({ x: 3, y: 2 });
    updateHero(hero, press('right'), canEnter); // starts moving right
    // Mash during the step: right, right, left. Only the last one counts.
    updateHero(hero, press('right'), canEnter);
    updateHero(hero, press('right'), canEnter);
    updateHero(hero, press('left'), canEnter);
    run(hero, NO_INPUT, 40);
    expect(hero.steps).toBe(2);
    expect(hero.from).toEqual({ x: 3, y: 2 }); // went right, then back left once
  });

  it('does nothing and costs no step when pressing into a wall', () => {
    const hero = createHero({ x: 1, y: 2 });
    updateHero(hero, press('down'), canEnter);
    run(hero, NO_INPUT, 20);
    expect(hero.steps).toBe(0);
    expect(hero.from).toEqual({ x: 1, y: 2 });
    expect(hero.facing).toBe('down'); // it still turns to face the wall
  });

  it('turns at the first opening when the new direction is held early (turn buffering)', () => {
    const hero = createHero({ x: 1, y: 2 });
    updateHero(hero, press('right'), canEnter);
    run(hero, hold('right'), 3);
    // Press up while walking right and keep both held: up is blocked until x = 5.
    updateHero(hero, { pressed: ['up'], held: ['up', 'right'] }, canEnter);
    run(hero, hold('up', 'right'), 60);
    expect(hero.from).toEqual({ x: 5, y: 1 });
    expect(hero.steps).toBe(5); // 4 steps right, 1 step up: no tile skipped, none wasted
  });
});
