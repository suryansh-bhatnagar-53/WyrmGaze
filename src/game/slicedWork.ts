/**
 * Work cut into small jobs and done a few milliseconds at a time, so no frame takes long (Milestone 5,
 * phase 7). The ladder sets the next maze up this way while the hero climbs (render/mazePrep.ts):
 * done all at once, the same work made the maze's first frame 45–55 ms long.
 *
 * No Phaser; the clock is passed in, so the tests can drive it.
 *
 * The list may grow: jobs the caller pushes onto it later are run too (the lava light's queue,
 * render/mazeLighting.ts), and `done` goes back to false until they have run.
 */
export interface SlicedWork {
  /** True once every job has run. */
  readonly done: boolean;
  /**
   * Runs jobs, in order, for about `budgetMs`: always at least one (so the work always moves on),
   * then more while the time since this call began is under the budget. A job is never cut short,
   * so keep each one well under the budget. Returns `done`.
   */
  runFor(budgetMs: number): boolean;
  /** Runs every job that is left, now. */
  finish(): void;
}

export function slicedWork(jobs: readonly (() => void)[], now: () => number = () => performance.now()): SlicedWork {
  let next = 0;
  return {
    get done(): boolean {
      return next >= jobs.length;
    },
    runFor(budgetMs: number): boolean {
      const start = now();
      do {
        const job = jobs[next];
        if (!job) break;
        next += 1;
        job();
      } while (next < jobs.length && now() - start < budgetMs);
      return next >= jobs.length;
    },
    finish(): void {
      while (next < jobs.length) {
        const job = jobs[next];
        next += 1;
        job?.();
      }
    },
  };
}
