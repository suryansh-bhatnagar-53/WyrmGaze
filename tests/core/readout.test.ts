import { describe, expect, it } from 'vitest';
import { createMazeSim, tick, type MazeSim } from '../../src/core/mazeSim';
import { placeAt } from '../../src/core/mover';
import { NO_INPUT, type MoveInput } from '../../src/core/player';
import { attemptReadout, formatClock, mazeReadout } from '../../src/core/readout';
import { CAVE_BAT, makeMaze, press } from './testMazes';

// Shortest path 16, so par 16 + ceil(16 / 5) = 20.
const CORRIDOR = ['###################', '#S...............X#', '###################'];
const CORRIDOR_WITH_VENT = ['###################', '#S.......V.......X#', '###################'];

/** Ticks until the maze ends (or fails the test). */
function playToTheEnd(sim: MazeSim, input: MoveInput = NO_INPUT): void {
  for (let i = 0; i < 1000 && sim.status === 'playing'; i++) tick(sim, i === 0 ? input : NO_INPUT);
  if (sim.status === 'playing') throw new Error('the maze never ended');
}

describe('formatClock', () => {
  it('writes whole seconds as mm:ss', () => {
    expect(formatClock(0)).toBe('00:00');
    expect(formatClock(9.9)).toBe('00:09');
    expect(formatClock(60)).toBe('01:00');
    expect(formatClock(75)).toBe('01:15');
    expect(formatClock(600)).toBe('10:00');
  });
});

describe('mazeReadout', () => {
  it('shows "--" until the lava has started', () => {
    const sim = createMazeSim(makeMaze(CORRIDOR), CAVE_BAT, 2024, 0);
    expect(mazeReadout(sim)).toBe('seed 2024  shortest 16  par 20  lava at --:-- · closest -- tiles');
  });

  it('names the final trial on maze 6', () => {
    const sim = createMazeSim(makeMaze(CORRIDOR), CAVE_BAT, 1, 0);
    expect(mazeReadout(sim, 'lavaRush')).toBe('seed 1  shortest 16  par 20  lava at --:-- · closest -- tiles  trial: Lava Rush');
  });
});

describe('attemptReadout: one line per attempt', () => {
  it('a catch', () => {
    const sim = createMazeSim(makeMaze(CORRIDOR, [{ x: 13, y: 1 }]), CAVE_BAT, 7, 1);
    placeAt(sim.hero, { x: 8, y: 1 });
    sim.hero.hearts = 1;
    const bat = sim.hunters[0];
    if (!bat) throw new Error('no hunter');
    placeAt(bat, { x: 8, y: 1 }); // touching the hero
    playToTheEnd(sim);

    expect(sim.status).toBe('caught');
    expect(attemptReadout('caught', sim)).toBe(
      'CAUGHT  hearts 0  time left 01:00  steps 0  seed 7  shortest 16  par 20  lava at --:-- · closest -- tiles',
    );
  });

  it('a burn', () => {
    // The timer runs out after 1 s; the vent is right next to the hero, so the first ring of lava takes him.
    const sim = createMazeSim(makeMaze(CORRIDOR_WITH_VENT, [], 1), CAVE_BAT, 3, 0);
    placeAt(sim.hero, { x: 8, y: 1 });
    playToTheEnd(sim);

    expect(sim.status).toBe('burned');
    expect(attemptReadout('burned', sim)).toBe(
      'BURNED  hearts 3  time left 00:00  steps 0  seed 3  shortest 16  par 20  lava at 00:01 · closest 0 tiles',
    );
  });

  it('a clear', () => {
    const sim = createMazeSim(makeMaze(CORRIDOR), CAVE_BAT, 5, 0);
    placeAt(sim.hero, { x: 16, y: 1 }); // one step from the exit
    playToTheEnd(sim, press('right'));

    expect(sim.status).toBe('cleared');
    expect(attemptReadout('cleared', sim)).toBe(
      'CLEARED  hearts 3  time left 01:00  steps 1  seed 5  shortest 16  par 20  lava at --:-- · closest -- tiles',
    );
  });
});
