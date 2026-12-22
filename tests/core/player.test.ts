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

/** Runs ticks and counts how many reported a bump. */
function bumps(hero: Hero, inputs: readonly MoveInput[]): number {
  return inputs.filter((input) => updateHero(hero, input, canEnter)).length;
}

describe('bumping into a wall (the wall_bump sound)', () => {
  it('a fresh press into a wall while standing still bumps once', () => {
    const hero = createHero({ x: 1, y: 2 });
    expect(bumps(hero, [press('down')])).toBe(1);
  });

  it('holding the key against the wall does not bump again on every repeat', () => {
    const hero = createHero({ x: 1, y: 2 });
    expect(bumps(hero, [press('down'), ...Array<MoveInput>(60).fill(hold('down'))])).toBe(1);
  });

  it('each new press bumps again', () => {
    const hero = createHero({ x: 1, y: 2 });
    expect(bumps(hero, [press('down'), NO_INPUT, press('down'), NO_INPUT, press('up')])).toBe(3);
  });

  it('a press that moves the hero is not a bump', () => {
    const hero = createHero({ x: 1, y: 2 });
    expect(bumps(hero, [press('right'), ...Array<MoveInput>(20).fill(NO_INPUT)])).toBe(0);
  });

  it('a turn pressed while walking, blocked on arrival, is not a bump (turn buffering)', () => {
    const hero = createHero({ x: 1, y: 2 });
    updateHero(hero, press('right'), canEnter);
    // Up is pressed mid-step; on arrival at (2, 2) it is blocked by the wall above.
    expect(bumps(hero, [press('up'), ...Array<MoveInput>(20).fill(NO_INPUT)])).toBe(0);
    expect(hero.from).toEqual({ x: 2, y: 2 });
  });

  it('walking into a wall with the key held does not bump (only fresh presses do)', () => {
    // From x = 22, hold right: the hero walks to the end of the corridor (x = 24) and stops.
    const hero = createHero({ x: 22, y: 2 });
    expect(bumps(hero, [press('right'), ...Array<MoveInput>(90).fill(hold('right'))])).toBe(0);
    expect(hero.from).toEqual({ x: 24, y: 2 });
  });
});
