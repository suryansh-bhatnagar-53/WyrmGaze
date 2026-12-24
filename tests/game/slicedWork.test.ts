import { describe, expect, it } from 'vitest';
import { slicedWork } from '../../src/game/slicedWork';

/** A clock the jobs move on by hand: each job "takes" its own number of milliseconds. */
function jobsTaking(durations: readonly number[]): { jobs: (() => void)[]; ran: number[]; now: () => number } {
  let time = 0;
  const ran: number[] = [];
  const jobs = durations.map((ms, index) => () => {
    ran.push(index);
    time += ms;
  });
  return { jobs, ran, now: () => time };
}

describe('sliced work', () => {
  it('runs the jobs in order, as many as fit in the budget, and at least one each time', () => {
    const { jobs, ran, now } = jobsTaking([1, 1, 1, 5, 1, 1]);
    const work = slicedWork(jobs, now);
    expect(work.done).toBe(false);
    // 1 + 1 + 1 = 3 ms: the budget of 3 is used up, so the fourth job waits.
    expect(work.runFor(3)).toBe(false);
    expect(ran).toEqual([0, 1, 2]);
    // The 5 ms job is over the budget, but one job always runs, so the work never stalls.
    expect(work.runFor(3)).toBe(false);
    expect(ran).toEqual([0, 1, 2, 3]);
    expect(work.runFor(3)).toBe(true);
    expect(ran).toEqual([0, 1, 2, 3, 4, 5]);
    expect(work.done).toBe(true);
  });

  it('does nothing more once done', () => {
    const { jobs, ran, now } = jobsTaking([1]);
    const work = slicedWork(jobs, now);
    expect(work.runFor(10)).toBe(true);
    expect(work.runFor(10)).toBe(true);
    work.finish();
    expect(ran).toEqual([0]);
  });

  it('finish() runs whatever is left at once', () => {
    const { jobs, ran, now } = jobsTaking([2, 2, 2, 2]);
    const work = slicedWork(jobs, now);
    work.runFor(1);
    expect(ran).toEqual([0]);
    work.finish();
    expect(ran).toEqual([0, 1, 2, 3]);
    expect(work.done).toBe(true);
  });

  it('runs jobs pushed onto the list later (a queue that grows, like the lava light)', () => {
    const { jobs, ran, now } = jobsTaking([1]);
    const work = slicedWork(jobs, now);
    expect(work.runFor(5)).toBe(true);
    jobs.push(() => ran.push(1));
    expect(work.done).toBe(false);
    expect(work.runFor(5)).toBe(true);
    expect(ran).toEqual([0, 1]);
  });

  it('an empty list is done from the start', () => {
    const work = slicedWork([], () => 0);
    expect(work.done).toBe(true);
    expect(work.runFor(5)).toBe(true);
  });
});
