/**
 * One Chapter 1 run (CLAUDE.md, "Run structure" and "The Wyrm's verdict"):
 * which six mazes, in which order, and how the Wyrm has judged the player so far.
 *
 * The run is one plain object that the scenes hand to each other. The
 * functions here never change it; they return a new one. All of a run's
 * randomness is drawn when it starts (the order, a seed for each maze's
 * hunters, the coin), so the run seed alone fixes the whole run.
 */
import { clamp } from './math';
import type { Difficulty, LayoutKind } from './maze';
import { nextInt, pickOne, shuffled, type Random } from './random';
import {
  FINAL_TRIAL_MAZE_NUMBER,
  FORGE_MAZE_NUMBER,
  MAZES_PER_RUN,
  MVP_CHALLENGES,
  type ChallengeId,
  type FinalTrialMode,
} from './runShape';
import { judgeMood, verdictFor, type Judgement, type Verdict } from './scoring';

/** What the run planner needs to know about each maze in the pool. */
export interface PoolMaze {
  readonly id: string;
  readonly difficulty: Difficulty;
}

/** A maze the player cleared, as it shows on the end screens. */
export interface MazeResult {
  readonly mazeId: string;
  readonly name: string;
  readonly shortestPath: number;
  readonly par: number;
  readonly steps: number;
  /** null for the final trial: there is no next maze to judge it for. */
  readonly verdict: Verdict | null;
  /**
   * Which layout was played: 'open' when the Forge's openings were floor (core/maze.ts,
   * layoutForHunters()). recordClear() always sets it, 'base' when it isn't given.
   */
  readonly layout?: LayoutKind;
}

/** The facts about a just-cleared maze that recordClear() needs. */
export type ClearedMaze = Omit<MazeResult, 'verdict'>;

export interface RunState {
  readonly seed: number;
  /** Maze ids for mazes 1–6. */
  readonly order: readonly string[];
  /** One seed per maze, for its hunters' randomness. */
  readonly mazeSeeds: readonly number[];
  /** The coin, tossed when the run starts. Only used if the mood lands in the middle. */
  readonly coin: FinalTrialMode;
  /** The challenge the Wyrm sets if the final trial is a challenge (impressed, or the coin's eye sigil). */
  readonly challenge: ChallengeId;
  /** One entry per cleared maze, in order. */
  readonly results: readonly MazeResult[];
  /** Hunters added to (or taken from) the next maze's base count. See recordClear(). */
  readonly modifier: number;
  /** How the final trial is set up; null until the Wyrm has decided. */
  readonly trial: FinalTrialMode | null;
}

/**
 * Mazes 1–4: two Easy then two Medium, picked at random from the pool, each
 * pair in a random order, no repeats. Maze 5 is the Forge (the "hard" maze),
 * maze 6 the Antechamber (the "final" maze). Returns null if the pool can't
 * make a full run.
 */
export function planRunOrder(pool: readonly PoolMaze[], random: Random): string[] | null {
  const idsOf = (difficulty: Difficulty): string[] => pool.filter((maze) => maze.difficulty === difficulty).map((maze) => maze.id);
  const easy = idsOf('easy');
  const medium = idsOf('medium');
  const hard = idsOf('hard');
  const final = idsOf('final');
  const forge = hard[0];
  const antechamber = final[0];
  if (easy.length < 2 || medium.length < 2 || hard.length !== 1 || final.length !== 1) return null;
  if (forge === undefined || antechamber === undefined) return null;
  // The first two of a shuffled list are a random pair in a random order.
  return [...shuffled(random, easy).slice(0, 2), ...shuffled(random, medium).slice(0, 2), forge, antechamber];
}

/**
 * Starts a run. `random` is the run's own generator, createRandom(seed),
 * already used to plan `order`; the maze seeds, the coin and the challenge
 * come next from it, in that order. The challenge is drawn last, so every
 * seed kept its maze order, maze seeds and coin when Milestone 4 added it.
 */
export function startRun(seed: number, order: readonly string[], random: Random): RunState {
  if (order.length !== MAZES_PER_RUN) throw new RangeError(`a run needs ${MAZES_PER_RUN} mazes, got ${order.length}`);
  const mazeSeeds = order.map(() => nextInt(random, 0xfffffffe) + 1);
  const coin: FinalTrialMode = nextInt(random, 2) === 0 ? 'challenge' : 'lavaRush';
  const challenge = pickOne(random, MVP_CHALLENGES);
  return { seed, order: [...order], mazeSeeds, coin, challenge, results: [], modifier: 0, trial: null };
}

/** 1–6: the maze being played (or about to be). */
export function mazeNumber(run: RunState): number {
  return run.results.length + 1;
}

export function currentMazeId(run: RunState): string {
  const id = run.order[run.results.length];
  if (id === undefined) throw new RangeError('the run is already over');
  return id;
}

/** The maze after the current one, or null for the final trial. */
export function nextMazeId(run: RunState): string | null {
  return run.order[run.results.length + 1] ?? null;
}

export function currentMazeSeed(run: RunState): number {
  const seed = run.mazeSeeds[run.results.length];
  if (seed === undefined) throw new RangeError('the run is already over');
  return seed;
}

/** activeEnemies = clamp(base + modifier, 1, 2 × base). */
export function huntersFor(baseEnemyCount: number, modifier: number): number {
  return clamp(baseEnemyCount + modifier, 1, 2 * baseEnemyCount);
}

export interface ClearOutcome {
  readonly run: RunState;
  /** null after the final trial. */
  readonly verdict: Verdict | null;
  /** How far the modifier really moved after the clamp: the change in hunters the Verdict screen shows. */
  readonly modifierChange: number;
}

/**
 * Records a cleared maze. Mazes 1–5 get a verdict, which moves the modifier:
 *
 *   modifier = clamp(modifier + verdict, 1 − nextBase, nextBase)
 *
 * where nextBase is the next maze's base hunter count. That keeps the next
 * maze between 1 and 2 × base hunters, and it clamps the modifier itself, not
 * just the hunter count: a strong start can't bank extra +3s above the cap,
 * so the first time the player struggles, the Wyrm eases off at once.
 * (Mossy, base 2: +3, +3, −1 gives 4, 4, 3 hunters.) The mood still adds up
 * the raw verdicts.
 *
 * `nextBase` is null only for the final trial, which gets no verdict.
 */
export function recordClear(run: RunState, cleared: ClearedMaze, nextBase: number | null): ClearOutcome {
  if (run.results.length >= MAZES_PER_RUN) throw new RangeError('the run is already over');
  const verdict = nextBase === null ? null : verdictFor(cleared.steps, cleared.shortestPath);
  const modifier = nextBase === null || verdict === null ? run.modifier : clamp(run.modifier + verdict, 1 - nextBase, nextBase);
  const next: RunState = { ...run, results: [...run.results, { ...cleared, layout: cleared.layout ?? 'base', verdict }], modifier };
  return { run: next, verdict, modifierChange: modifier - run.modifier };
}

/**
 * Where a cleared maze leads: the Verdict screen after mazes 1–4, the
 * Judgement after maze 5 (the Forge gets no Verdict screen), and Chapter 1
 * complete after maze 6. Call it with the run returned by recordClear().
 */
export function afterClear(run: RunState): 'verdict' | 'judgement' | 'chapterComplete' {
  const cleared = run.results.length;
  if (cleared === FORGE_MAZE_NUMBER) return 'judgement';
  if (cleared === FINAL_TRIAL_MAZE_NUMBER) return 'chapterComplete';
  return 'verdict';
}

/** The verdicts given so far, in maze order (the Forge's last). */
export function verdictsSoFar(run: RunState): Verdict[] {
  return run.results.flatMap((result) => (result.verdict === null ? [] : [result.verdict]));
}

/** The raw verdicts added up (−5 to +15 after the Forge). The modifier's clamp doesn't touch it. */
export function moodScore(run: RunState): number {
  return verdictsSoFar(run).reduce<number>((sum, verdict) => sum + verdict, 0);
}

/** The Wyrm's judgement after the Forge. */
export function judgeRun(run: RunState): Judgement {
  return judgeMood(moodScore(run));
}

/** The final trial the judgement leads to: impressed = a challenge, bored = Lava Rush, otherwise the coin. */
export function trialFor(run: RunState): FinalTrialMode {
  switch (judgeRun(run)) {
    case 'impressed':
      return 'challenge';
    case 'bored':
      return 'lavaRush';
    case 'coinToss':
      return run.coin;
  }
}

/** The card the player went through sets the trial (dev keys can pick either card). */
export function withTrial(run: RunState, trial: FinalTrialMode): RunState {
  return { ...run, trial };
}

/**
 * The same run with another challenge (the challenge card's dev keys 1/2/3, so each challenge can
 * be tried from any run). Nothing else changes: the challenge is the run seed's last draw.
 */
export function withChallenge(run: RunState, challenge: ChallengeId): RunState {
  return { ...run, challenge };
}
