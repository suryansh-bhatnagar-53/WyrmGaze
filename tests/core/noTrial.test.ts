/**
 * A maze with no final trial must play exactly as it did before Milestone 4 added the trial
 * hooks (Decisions log, 2026-12-22: "no trial = today's events, tick by tick").
 *
 * How: 16 scripted runs (two per cave: one at its most hunters, one with a single hunter) were recorded with the
 * rules as they were before the hooks. Every tick, the tick's events and the whole state that
 * matters (hero, hunters, timer, lava) are written out as text and folded into a checksum
 * (FNV-1a, 32 bits); one checksum is kept per second of play. Any difference in any tick
 * changes that second's checksum, and the test names the run and the first second that differs.
 *
 * The recording is tests/core/noTrialRecording.json (scripts/simRecording.js explains how to
 * make a new one: only when a rule change is meant to change play).
 */
import { describe, expect, it } from 'vitest';
import enemies from '../../src/data/enemies.json';
import environments from '../../src/data/environments.json';
import boneHollow from '../../src/data/mazes/bone-hollow.json';
import crystalVeins from '../../src/data/mazes/crystal-veins.json';
import floodedTunnels from '../../src/data/mazes/flooded-tunnels.json';
import fungalGrotto from '../../src/data/mazes/fungal-grotto.json';
import koboldMines from '../../src/data/mazes/kobold-mines.json';
import mossyEntrance from '../../src/data/mazes/mossy-entrance.json';
import obsidianForge from '../../src/data/mazes/obsidian-forge.json';
import wyrmsAntechamber from '../../src/data/mazes/wyrms-antechamber.json';
import { readRecording, recordingRequested, writeRecording } from '../../scripts/simRecording.js';
import { distancesFrom, nextStepToward } from '../../src/core/bfs';
import { checkEnemyType, type EnemyType } from '../../src/core/enemy';
import { DIRECTIONS, type Direction } from '../../src/core/grid';
import { isOpenTile, loadMaze, type Maze, type MazeDef } from '../../src/core/maze';
import { createMazeSim, setTimeLeft, tick, type MazeSim, type SimEvent } from '../../src/core/mazeSim';
import { currentTile } from '../../src/core/mover';
import type { MoveInput } from '../../src/core/player';
import { createRandom, nextInt, pickOne, type Random } from '../../src/core/random';
import { TICKS_PER_SECOND } from '../../src/core/tuning';
import { directionBetween } from './testMazes';

/**
 * The recording was made before Lava Rush moved the Antechamber's vents: (26, 3) to (25, 4)
 * (Decisions log, 2026-12-22), then (17, 4) and (25, 4) to (27, 11) and (9, 3) (2026-12-23). Those
 * are content changes, not rules changes, so the Antechamber runs here on its grid as it was then:
 * rows 3, 4 and 11 put back, everything else from the file.
 */
const ANTECHAMBER_AS_RECORDED: MazeDef = {
  ...(wyrmsAntechamber as MazeDef),
  grid: wyrmsAntechamber.grid.map((row, y) => {
    if (y === 3) return '#.#...#...#.#.#.....#...#.V.#';
    if (y === 4) return '#.#.#.#.#.#.#.###V#.#####.#.#';
    if (y === 11) return '#.....#.#.#...#.#.#.V.....#.#';
    return row;
  }),
};

const MAZE_DEFS = [
  mossyEntrance,
  fungalGrotto,
  boneHollow,
  crystalVeins,
  floodedTunnels,
  koboldMines,
  obsidianForge,
  ANTECHAMBER_AS_RECORDED,
] as MazeDef[];
const RUNS_PER_MAZE = 2;
/** Each run lasts at most this long (or until it is cleared, burned or caught). */
const MAX_SECONDS = 45;
/** The script sets the timer to 4 s here, so most runs see the lava too. */
const LAVA_AT_SECOND = 20;

interface RecordedRun {
  readonly maze: string;
  readonly seed: number;
  readonly hunters: number;
  readonly status: string;
  /** One checksum per second of play, as 8 hex digits. */
  readonly perSecond: readonly string[];
}

function enemyTypeFor(maze: Maze): EnemyType {
  const environment = environments.find((env) => env.id === maze.environmentId);
  const def = enemies.find((enemy) => enemy.id === environment?.enemyTypeId);
  if (!def) throw new Error(`no enemy type for ${maze.id}`);
  return checkEnemyType(def);
}

/**
 * The scripted player: a few ticks at a time it either heads for the exit, holds a random
 * direction (bumping walls, wandering into hunters), taps a key, or stands still. Its own
 * generator, so the sim's randomness is untouched.
 */
function createScript(maze: Maze, seed: number): (sim: MazeSim) => MoveInput {
  const random: Random = createRandom(seed * 7919 + 17);
  const toExit = distancesFrom(maze.grid, [maze.exit], (point) => isOpenTile(maze.grid, point));
  let mode: 'exit' | 'hold' | 'tap' | 'still' = 'still';
  let direction: Direction = 'right';
  let ticksLeft = 0;
  return (sim) => {
    if (ticksLeft <= 0) {
      const roll = nextInt(random, 10);
      mode = roll < 4 ? 'exit' : roll < 7 ? 'hold' : roll < 9 ? 'tap' : 'still';
      direction = pickOne(random, DIRECTIONS);
      ticksLeft = 10 + nextInt(random, 50);
    }
    ticksLeft -= 1;
    switch (mode) {
      case 'exit': {
        const here = currentTile(sim.hero);
        const next = nextStepToward(maze.grid, toExit, here);
        const way = next ? directionBetween(here, next) : direction;
        return { pressed: [], held: [way] };
      }
      case 'hold':
        return { pressed: [], held: [direction] };
      case 'tap':
        return ticksLeft % 12 === 0 ? { pressed: [direction], held: [direction] } : { pressed: [], held: [] };
      case 'still':
        return { pressed: [], held: [] };
    }
  };
}

/** Everything a tick did and left behind, as text. Progress is rounded so the text is stable. */
function tickText(sim: MazeSim, events: readonly SimEvent[]): string {
  const round = (value: number): number => Math.round(value * 1e6) / 1e6;
  const hero = sim.hero;
  const hunters = sim.hunters.map((h) => [
    h.id,
    h.from.x,
    h.from.y,
    h.to.x,
    h.to.y,
    round(h.progress),
    h.alive,
    h.state,
    h.route.length,
    h.shoutTicksLeft,
    h.chaseTicks,
    h.lostTicks,
    h.lastSeen ? `${h.lastSeen.x},${h.lastSeen.y}` : '-',
    h.cooldownTicks,
  ]);
  const lavaTiles = sim.lava.tiles.filter(Boolean).length;
  return JSON.stringify([
    events,
    [hero.from.x, hero.from.y, hero.to.x, hero.to.y, round(hero.progress), hero.facing, hero.steps, hero.hearts, hero.invulnerableTicks],
    hunters,
    sim.status,
    sim.ticksLeft,
    lavaTiles,
    sim.closestLava,
  ]);
}

/** FNV-1a, 32 bits: a simple, well-known checksum. `hash` carries on from the previous text. */
function fnv1a(text: string, hash: number): number {
  let h = hash;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

function playRun(def: MazeDef, seed: number, hunters: number): RecordedRun {
  const maze = loadMaze(def);
  const sim = createMazeSim(maze, enemyTypeFor(maze), seed, hunters);
  const script = createScript(maze, seed);
  const perSecond: string[] = [];
  let hash = 0x811c9dc5;
  for (let t = 1; t <= MAX_SECONDS * TICKS_PER_SECOND && sim.status === 'playing'; t++) {
    if (t === LAVA_AT_SECOND * TICKS_PER_SECOND) setTimeLeft(sim, 4);
    hash = fnv1a(tickText(sim, tick(sim, script(sim))), hash);
    if (t % TICKS_PER_SECOND === 0 || sim.status !== 'playing') perSecond.push(hash.toString(16).padStart(8, '0'));
  }
  return { maze: maze.id, seed, hunters, status: sim.status, perSecond };
}

/** Per cave: one run at its most hunters (2 × base), one with a single hunter (so some runs are cleared). */
function playAllRuns(): RecordedRun[] {
  return MAZE_DEFS.flatMap((def, mazeIndex) => {
    const seed = 1 + mazeIndex * RUNS_PER_MAZE;
    return [playRun(def, seed, 2 * def.baseEnemyCount), playRun(def, seed + 1, 1)];
  });
}

describe('a maze with no final trial plays exactly as before Milestone 4', () => {
  const runs = playAllRuns();

  it('the scripted runs cover clears, deaths and the lava', () => {
    const statuses = new Set(runs.map((run) => run.status));
    expect(statuses.has('cleared')).toBe(true);
    expect(statuses.has('burned') || statuses.has('caught')).toBe(true);
  });

  it('every run gives the recorded events and state, tick by tick', () => {
    if (recordingRequested()) {
      writeRecording({ note: 'Made by tests/core/noTrial.test.ts before the Milestone 4 trial hooks.', runs });
      return;
    }
    const recorded = (readRecording() as { runs: RecordedRun[] }).runs;
    expect(runs.length).toBe(recorded.length);
    runs.forEach((run, i) => {
      const old = recorded[i];
      const label = `${run.maze} seed ${run.seed}`;
      expect(run.maze, label).toBe(old?.maze);
      const firstDifferent = run.perSecond.findIndex((sum, second) => sum !== old?.perSecond[second]);
      expect(firstDifferent === -1 ? 'same' : `differs from second ${firstDifferent + 1}`, label).toBe('same');
      expect(run.perSecond.length, label).toBe(old?.perSecond.length);
      expect(run.status, label).toBe(old?.status);
    });
  });
});
