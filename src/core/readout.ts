/**
 * The dev readout's text, for the playtest notes. Pure functions of the maze
 * and run state: the game layer only shows the result, and only in dev builds.
 *
 *   in the maze:  seed 2024  maze 1/6  shortest 50  par 60  lava at 01:00 · closest 4 tiles
 *   end screen:   CAUGHT  hearts 0  time left 00:00  steps 83  seed 2024  maze 1/6  shortest 50  par 60  lava at 01:00 · closest 4 tiles
 *   verdict:      verdict +2  modifier +2  next hunters 4
 *   judgement:    verdicts +3 +3 0 -1 +2  mood 7  coin toss  trial Lava Rush  (or: trial challenge the-gaze)
 *
 * The seed is the run seed: in a dev build, ?seed=2024 replays the same run.
 * The end-screen line starts with the result and the run numbers, so one line
 * holds a whole attempt.
 */
import { secondsLeft, type MazeSim, type SimStatus } from './mazeSim';
import { judgeRun, mazeNumber, moodScore, trialFor, verdictsSoFar, type RunState } from './run';
import { MAZES_PER_RUN, type ChallengeId, type FinalTrialMode } from './runShape';
import { formatVerdict } from './scoring';
import { TICKS_PER_SECOND } from './tuning';

/** How an attempt ended. */
export type AttemptResult = Exclude<SimStatus, 'playing'>;

/** Whole seconds as mm:ss, e.g. 75 → "01:15". */
export function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const mm = String(Math.floor(whole / 60)).padStart(2, '0');
  const ss = String(whole % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

/** "Lava Rush", or "challenge" and which one, e.g. "challenge the-gaze". */
export function trialName(trial: FinalTrialMode, challenge: ChallengeId): string {
  return trial === 'challenge' ? `challenge ${challenge}` : 'Lava Rush';
}

/**
 * The line shown in the maze: run seed, which maze, shortest path, par, then
 * when the vents opened (time into the maze) and the closest the lava has
 * come to the hero in BFS steps. "--" until each has happened. `run` is the
 * run as it is while this maze is played (before its clear is recorded).
 */
export function mazeReadout(sim: MazeSim, run: RunState): string {
  const lavaAt = sim.lavaStartTick === null ? '--:--' : formatClock(sim.lavaStartTick / TICKS_PER_SECOND);
  const lava = `lava at ${lavaAt} · closest ${sim.closestLava ?? '--'} tiles`;
  const trial = run.trial ? `  trial: ${trialName(run.trial, run.challenge)}` : '';
  // Only a maze with extra-hunter openings (the Forge) has two layouts to tell apart.
  const layout = sim.maze.openings.length > 0 ? `  layout ${sim.maze.layout}` : '';
  // sim.scoring: Sealed Gate's shortest and par run through its runes.
  return `seed ${run.seed}  maze ${mazeNumber(run)}/${MAZES_PER_RUN}${layout}  shortest ${sim.scoring.shortestPath}  par ${sim.scoring.par}  ${lava}${trial}`;
}

/**
 * The line shown on the end screen: the result, hearts left, time left (as the
 * HUD shows it) and steps, then the maze line. The result and steps are passed
 * in rather than read from the sim, because dev keys 1–3 clear a maze without
 * walking it.
 */
export function attemptReadout(result: AttemptResult, sim: MazeSim, run: RunState, steps = sim.hero.steps): string {
  const attempt = `${result.toUpperCase()}  hearts ${sim.hero.hearts}  time left ${formatClock(secondsLeft(sim))}  steps ${steps}`;
  return `${attempt}  ${mazeReadout(sim, run)}`;
}

/** The Verdict screen's numbers: the verdict, the modifier after the clamp, and the next maze's hunters. */
export function verdictReadout(verdict: number, modifier: number, nextHunters: number): string {
  return `verdict ${formatVerdict(verdict)}  modifier ${formatVerdict(modifier)}  next hunters ${nextHunters}`;
}

/** The Judgement screen's numbers: the five verdicts, the mood, the outcome and the trial it leads to. */
export function judgementReadout(run: RunState): string {
  const verdicts = verdictsSoFar(run).map(formatVerdict).join(' ');
  const outcome = { impressed: 'impressed', bored: 'bored', coinToss: 'coin toss' }[judgeRun(run)];
  return `verdicts ${verdicts}  mood ${moodScore(run)}  ${outcome}  trial ${trialName(trialFor(run), run.challenge)}`;
}
