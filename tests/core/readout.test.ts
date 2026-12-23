import { describe, expect, it } from 'vitest';
import obsidianForge from '../../src/data/mazes/obsidian-forge.json';
import { loadMaze, loadOpenLayout, type MazeDef } from '../../src/core/maze';
import { createMazeSim, tick, type MazeSim } from '../../src/core/mazeSim';
import { placeAt } from '../../src/core/mover';
import { NO_INPUT, type MoveInput } from '../../src/core/player';
import { createRandom } from '../../src/core/random';
import { attemptReadout, formatClock, judgementReadout, mazeReadout, verdictReadout } from '../../src/core/readout';
import { recordClear, startRun, withTrial, type RunState } from '../../src/core/run';
import { devClearSteps, parFor } from '../../src/core/scoring';
import { CAVE_BAT, makeMaze, press } from './testMazes';

// Shortest path 16, so par 16 + ceil(16 / 5) = 20.
const CORRIDOR = ['###################', '#S...............X#', '###################'];
const CORRIDOR_WITH_VENT = ['###################', '#S.......V.......X#', '###################'];

/** A run at maze 1, with the stand-in order (the same maze six times). */
function runAt(seed: number): RunState {
  return startRun(seed, Array<string>(6).fill('test'), createRandom(seed));
}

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
    expect(mazeReadout(sim, runAt(2024))).toBe('seed 2024  maze 1/6  shortest 16  par 20  lava at --:-- · closest -- tiles');
  });

  it('names the final trial on maze 6', () => {
    const sim = createMazeSim(makeMaze(CORRIDOR), CAVE_BAT, 1, 0);
    expect(mazeReadout(sim, withTrial(runAt(1), 'lavaRush'))).toBe('seed 1  maze 1/6  shortest 16  par 20  lava at --:-- · closest -- tiles  trial: Lava Rush');
  });

  it("names the layout played, only for a maze that has two (the Forge's open layout)", () => {
    const def = obsidianForge as MazeDef;
    const open = loadOpenLayout(def);
    if (!open) throw new Error('the Forge has an open layout');
    expect(mazeReadout(createMazeSim(open, CAVE_BAT, 1, 0), runAt(1))).toBe(
      'seed 1  maze 1/6  layout open  shortest 82  par 99  lava at --:-- · closest -- tiles',
    );
    expect(mazeReadout(createMazeSim(loadMaze(def), CAVE_BAT, 1, 0), runAt(1))).toContain('maze 1/6  layout base  shortest 82');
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
    expect(attemptReadout('caught', sim, runAt(7))).toBe(
      'CAUGHT  hearts 0  time left 01:00  steps 0  seed 7  maze 1/6  shortest 16  par 20  lava at --:-- · closest -- tiles',
    );
  });

  it('a burn', () => {
    // The timer runs out after 1 s; the vent is right next to the hero, so the first ring of lava takes him.
    const sim = createMazeSim(makeMaze(CORRIDOR_WITH_VENT, [], 1), CAVE_BAT, 3, 0);
    placeAt(sim.hero, { x: 8, y: 1 });
    playToTheEnd(sim);

    expect(sim.status).toBe('burned');
    expect(attemptReadout('burned', sim, runAt(3))).toBe(
      'BURNED  hearts 3  time left 00:00  steps 0  seed 3  maze 1/6  shortest 16  par 20  lava at 00:01 · closest 0 tiles',
    );
  });

  it('a clear', () => {
    const sim = createMazeSim(makeMaze(CORRIDOR), CAVE_BAT, 5, 0);
    placeAt(sim.hero, { x: 16, y: 1 }); // one step from the exit
    playToTheEnd(sim, press('right'));

    expect(sim.status).toBe('cleared');
    expect(attemptReadout('cleared', sim, runAt(5))).toBe(
      'CLEARED  hearts 3  time left 01:00  steps 1  seed 5  maze 1/6  shortest 16  par 20  lava at --:-- · closest -- tiles',
    );
  });

  it('a clear by dev key shows the steps it pretends to', () => {
    const sim = createMazeSim(makeMaze(CORRIDOR), CAVE_BAT, 5, 0);
    expect(attemptReadout('cleared', sim, runAt(5), 24)).toContain('steps 24  seed 5');
  });

  it('counts the maze number from the run', () => {
    const sim = createMazeSim(makeMaze(CORRIDOR), CAVE_BAT, 5, 0);
    const clear = { mazeId: 'test', name: 'Test maze', shortestPath: 16, par: parFor(16), steps: 16 };
    const run = recordClear(recordClear(runAt(5), clear, 1).run, clear, 1).run;
    expect(mazeReadout(sim, run)).toContain('seed 5  maze 3/6');
  });
});

describe('verdictReadout', () => {
  it('shows the verdict, the clamped modifier and the next maze\'s hunters', () => {
    expect(verdictReadout(2, 2, 4)).toBe('verdict +2  modifier +2  next hunters 4');
    expect(verdictReadout(-1, -1, 1)).toBe('verdict -1  modifier -1  next hunters 1');
    expect(verdictReadout(0, 0, 2)).toBe('verdict 0  modifier 0  next hunters 2');
  });
});

describe('judgementReadout', () => {
  /** Clears five Mossy-sized mazes with these step counts (shortest 50, par 60). */
  function judgedRun(stepCounts: number[]): RunState {
    let run = runAt(11);
    for (const steps of stepCounts) {
      run = recordClear(run, { mazeId: 'test', name: 'Test maze', shortestPath: 50, par: parFor(50), steps }, 2).run;
    }
    return run;
  }
  const { perfect, atPar, tooMany } = devClearSteps(50);

  it('the five verdicts, the mood, the outcome and the trial (with the challenge the run drew)', () => {
    const impressed = judgedRun([perfect, perfect, perfect, perfect, 52]);
    expect(judgementReadout(impressed)).toBe(`verdicts +3 +3 +3 +3 +2  mood 14  impressed  trial challenge ${impressed.challenge}`);
    expect(judgementReadout(judgedRun([tooMany, tooMany, tooMany, atPar, atPar]))).toBe(
      'verdicts -1 -1 -1 0 0  mood -3  bored  trial Lava Rush',
    );
  });

  it('a coin toss names the trial the coin gives', () => {
    const run = judgedRun([perfect, perfect, atPar, tooMany, 52]);
    const trial = run.coin === 'challenge' ? `challenge ${run.challenge}` : 'Lava Rush';
    expect(judgementReadout(run)).toBe(`verdicts +3 +3 0 -1 +2  mood 7  coin toss  trial ${trial}`);
  });
});
