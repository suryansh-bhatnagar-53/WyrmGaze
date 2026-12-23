import { describe, expect, it } from 'vitest';
import { createRandom } from '../../src/core/random';
import { currentMazeId, huntersFor, nextMazeId, planRunOrder, recordClear, startRun, type RunState } from '../../src/core/run';
import { devClearSteps, type Verdict } from '../../src/core/scoring';
import { allMazes, mazeById, mazePool, playedMaze } from '../../src/game/content';
import {
  OPEN_LAYOUT_CUE,
  TAUNT_ALL_SENT,
  TAUNT_LAST_SENT,
  TAUNT_NONE_BACK,
  VERDICT_MAX_LINES,
  WYRM_WORDS,
  judgementLine,
  nextCaveLine,
  verdictScreenLines,
  type VerdictScreen,
} from '../../src/game/verdictText';

const VERDICTS: readonly Verdict[] = [3, 2, 1, 0, -1];

/** A Verdict screen for Bone Hollow, with only the verdict and the real change varying. */
function screen(verdict: Verdict, modifierChange: number): string[] {
  return verdictScreenLines({ mazesCleared: 1, verdict, modifierChange, nextCaveName: 'Bone Hollow', nextHunters: 4 });
}

/** The threats that promise more hunters (every positive verdict's). */
const MORE_THREATS = VERDICTS.filter((v) => v > 0).map((v) => WYRM_WORDS[v].threat);

describe('nextCaveLine: the next cave and its real hunter count', () => {
  it('names the cave and the count, with "hunter" for one', () => {
    expect(nextCaveLine('Fungal Grotto', 3)).toBe('Next: Fungal Grotto · 3 hunters');
    expect(nextCaveLine('Crystal Veins', 1)).toBe('Next: Crystal Veins · 1 hunter');
  });

  it('hand test: keys 1, 1, 3, 2 on mazes 1–4 (bases 2, 2, 3, 3, then the Forge, 3) say 4, 6, 5 and 5 hunters', () => {
    const bases = [2, 2, 3, 3, 3];
    const keys = devClearSteps(50); // any maze size works the same way
    const steps = [keys.perfect, keys.perfect, keys.tooMany, keys.atPar]; // +3, +3, −1, 0
    let run = startRun(1, ['m1', 'm2', 'm3', 'm4', 'm5', 'm6'], createRandom(1));
    const lines: string[] = [];
    steps.forEach((count, i) => {
      const nextBase = bases[i + 1] ?? 0;
      run = recordClear(run, { mazeId: `m${i + 1}`, name: 'Cave', shortestPath: 50, par: 60, steps: count }, nextBase).run;
      lines.push(nextCaveLine(i === 3 ? 'Obsidian Forge' : 'Cave', huntersFor(nextBase, run.modifier)));
    });
    expect(lines).toEqual([
      'Next: Cave · 4 hunters',
      'Next: Cave · 6 hunters',
      'Next: Cave · 5 hunters',
      'Next: Obsidian Forge · 5 hunters',
    ]);
  });
});

describe('verdictScreenLines: the Verdict screen, with the real change after the clamp', () => {
  it('normal: the judgement and the threat, then the change, then the next cave', () => {
    expect(screen(3, 3)).toEqual([
      'Maze 1 cleared.',
      '"Not one step wasted. Then I shall send more."',
      '',
      'Hunters in the next maze: +3',
      'Next: Bone Hollow · 4 hunters',
    ]);
    expect(screen(-1, -1)[1]).toBe('"Lost, little slayer? I will call some back."');
    expect(screen(-1, -1)[3]).toBe('Hunters in the next maze: -1');
    expect(screen(0, 0).slice(1, 4)).toEqual(['"Adequate. Nothing changes."', '', 'Hunters in the next maze: no change']);
  });

  it('full cap: the judgement, then the Wyrm\'s taunt instead of the threat, and no change line', () => {
    for (const verdict of [3, 2, 1] as const) {
      expect(screen(verdict, 0)).toEqual([
        'Maze 1 cleared.',
        `"${WYRM_WORDS[verdict].judgement}"`,
        `"${TAUNT_ALL_SENT}"`,
        '',
        'Next: Bone Hollow · 4 hunters',
      ]);
    }
  });

  it('part cap: the threat holds, the real change, then the Wyrm says that is every hunter it has', () => {
    expect(screen(3, 2)).toEqual([
      'Maze 1 cleared.',
      '"Not one step wasted. Then I shall send more."',
      '',
      'Hunters in the next maze: +2',
      `"${TAUNT_LAST_SENT}"`,
      'Next: Bone Hollow · 4 hunters',
    ]);
    expect(screen(2, 1)[4]).toBe(`"${TAUNT_LAST_SENT}"`);
  });

  it('floor: "Lost, little slayer?", then the Wyrm calls none back, and no change line', () => {
    const floor = verdictScreenLines({ mazesCleared: 1, verdict: -1, modifierChange: 0, nextCaveName: 'Bone Hollow', nextHunters: 1 });
    expect(floor).toEqual([
      'Maze 1 cleared.',
      '"Lost, little slayer?"',
      '"I\'ll call none back. Even one hunter is too many for you."',
      '',
      'Next: Bone Hollow · 1 hunter',
    ]);
  });

  it('the floor taunt says "one hunter" because the floor is always exactly 1 hunter', () => {
    // At the floor the modifier is 1 − base, whatever the cave's base.
    for (const base of new Set(allMazes().map((maze) => maze.baseEnemyCount))) {
      expect(huntersFor(base, 1 - base), `base ${base}`).toBe(1);
    }
    expect(TAUNT_NONE_BACK).toContain('one hunter');
    expect(TAUNT_NONE_BACK).not.toContain('these few');
  });

  it('a change the clamp cannot make (against the verdict) gets no threat at all', () => {
    expect(screen(1, -1)).toEqual(['Maze 1 cleared.', '"Better than most."', '', 'Hunters in the next maze: -1', 'Next: Bone Hollow · 4 hunters']);
  });
});

describe('no two lines on a Verdict screen contradict each other', () => {
  const everyScreen = VERDICTS.flatMap((verdict) => [-3, -2, -1, 0, 1, 2, 3].map((change) => ({ verdict, change, lines: screen(verdict, change) })));
  const says = (lines: string[], words: string): boolean => lines.some((line) => line.includes(words));

  it('never threatens more hunters next to a blocked rise', () => {
    for (const { verdict, change, lines } of everyScreen) {
      const threatensMore = MORE_THREATS.some((threat) => says(lines, threat));
      expect(threatensMore && says(lines, TAUNT_ALL_SENT), `${verdict} ${change}`).toBe(false);
      // A threat of more is only made when more really come.
      if (threatensMore) expect(change, `${verdict} ${change}`).toBeGreaterThan(0);
    }
  });

  it('only threatens to call hunters back when some really go, and never says "+" unless some come', () => {
    for (const { verdict, change, lines } of everyScreen) {
      if (says(lines, WYRM_WORDS[-1].threat)) expect(change, `${verdict} ${change}`).toBeLessThan(0);
      if (says(lines, '+')) expect(change, `${verdict} ${change}`).toBeGreaterThan(0);
    }
  });

  it('has no narrator line about the cap or floor: the Wyrm speaks every taunt, in quotes', () => {
    for (const { lines } of everyScreen) {
      expect(lines.join('\n')).not.toMatch(/The Wyrm can/);
      for (const taunt of [TAUNT_ALL_SENT, TAUNT_LAST_SENT, TAUNT_NONE_BACK]) {
        for (const line of lines.filter((l) => l.includes(taunt))) expect(line).toMatch(/^".*"$/);
      }
    }
  });
});

describe('every Verdict screen fits', () => {
  /**
   * 10 px monospace: a character is at most 0.6 em wide (Courier New, the widest usual one; Consolas
   * is 0.55), so 6 px. 74 characters is 444 px, leaving 18 px each side of the 480 px screen.
   * The browser check measures the real widths.
   */
  const MAX_CHARS = 74;
  const caveNames = allMazes().map((maze) => maze.name);

  it(`in ${VERDICT_MAX_LINES} lines and ${MAX_CHARS} characters a line, for every case, cave and count`, () => {
    for (const verdict of VERDICTS) {
      for (const change of [-1, 0, 1, 2, 3]) {
        for (const nextCaveName of caveNames) {
          const lines = verdictScreenLines({ mazesCleared: 4, verdict, modifierChange: change, nextCaveName, nextHunters: 6 });
          expect(lines.length, `${verdict} ${change}`).toBeLessThanOrEqual(VERDICT_MAX_LINES);
          for (const line of lines) expect(line.length, line).toBeLessThanOrEqual(MAX_CHARS);
        }
      }
    }
  });
});

describe('hand test on ?seed=4 (Fungal, Bone, Flooded, Kobold, Forge, Antechamber)', () => {
  /** The Verdict screens after dev keys 1 (+3), 2 (0) or 3 (−1) on mazes 1–4, as MazeScene and VerdictScene build them. */
  function screensAfterKeys(keys: readonly (1 | 2 | 3)[]): string[][] {
    return playKeys(keys).screens;
  }

  /** The same, with the run they lead to. */
  function playKeys(keys: readonly (1 | 2 | 3)[]): { screens: string[][]; run: RunState } {
    const random = createRandom(4);
    const order = planRunOrder(mazePool(), random);
    if (!order) throw new Error('no run');
    let run = startRun(4, order, random);
    const screens = keys.map((key) => {
      const maze = mazeById(currentMazeId(run));
      const steps = devClearSteps(maze.shortestPath);
      const nextId = nextMazeId(run);
      if (nextId === null) throw new Error('no next maze');
      const nextBase = mazeById(nextId).baseEnemyCount;
      const count = key === 1 ? steps.perfect : key === 2 ? steps.atPar : steps.tooMany;
      const cleared = { mazeId: maze.id, name: maze.name, shortestPath: maze.shortestPath, par: maze.par, steps: count };
      const outcome = recordClear(run, cleared, nextBase);
      run = outcome.run;
      if (outcome.verdict === null) throw new Error('no verdict');
      const shown: VerdictScreen = {
        mazesCleared: run.results.length,
        verdict: outcome.verdict,
        modifierChange: outcome.modifierChange,
        nextCaveName: mazeById(currentMazeId(run)).name,
        nextHunters: huntersFor(nextBase, run.modifier),
      };
      return verdictScreenLines(shown);
    });
    return { screens, run };
  }

  it('the open Forge: key 1 on mazes 1–4 sends 6 hunters, so the five pits open', () => {
    const { screens, run } = playKeys([1, 1, 1, 1]);
    expect(screens[3]?.at(-1)).toBe('Next: Obsidian Forge · 6 hunters');
    expect(currentMazeId(run)).toBe('obsidian-forge');
    const { maze, hunters } = playedMaze(currentMazeId(run), run.modifier);
    expect([hunters, maze.layout]).toEqual([6, 'open']);
  });

  it('the Forge as written: key 2 on mazes 1–4 leaves it its own 3 hunters, no openings', () => {
    const { screens, run } = playKeys([2, 2, 2, 2]);
    expect(screens[3]?.at(-1)).toBe('Next: Obsidian Forge · 3 hunters');
    const { maze, hunters } = playedMaze(currentMazeId(run), run.modifier);
    expect([hunters, maze.layout]).toEqual([3, 'base']);
  });

  it('part cap: key 1 on maze 1 (+3, but Bone Hollow can take only +2)', () => {
    expect(screensAfterKeys([1])[0]).toEqual([
      'Maze 1 cleared.',
      '"Not one step wasted. Then I shall send more."',
      '',
      'Hunters in the next maze: +2',
      `"${TAUNT_LAST_SENT}"`,
      'Next: Bone Hollow · 4 hunters',
    ]);
  });

  it('full cap: keys 1, 1, 1 (the third Verdict screen; the second is a part cap, +1)', () => {
    const screens = screensAfterKeys([1, 1, 1]);
    expect(screens[1]?.[3]).toBe('Hunters in the next maze: +1');
    expect(screens[2]).toEqual(['Maze 3 cleared.', '"Not one step wasted."', `"${TAUNT_ALL_SENT}"`, '', 'Next: Kobold Mines · 6 hunters']);
  });

  it('floor: keys 3, 3, 3 (the third Verdict screen; the first two really call one back)', () => {
    const screens = screensAfterKeys([3, 3, 3]);
    expect(screens[0]?.[3]).toBe('Hunters in the next maze: -1');
    expect(screens[1]?.[3]).toBe('Hunters in the next maze: -1');
    expect(screens[2]).toEqual(['Maze 3 cleared.', '"Lost, little slayer?"', `"${TAUNT_NONE_BACK}"`, '', 'Next: Kobold Mines · 1 hunter']);
  });
});

describe('the open Forge\'s cue', () => {
  it("is Suryansh's wording, one line that fits the screen (at 6 px a character, the widest monospace)", () => {
    expect(OPEN_LAYOUT_CUE).toBe('The pits have cooled. New paths are open.');
    expect(OPEN_LAYOUT_CUE.length * 6).toBeLessThanOrEqual(444);
  });
});

describe('the Wyrm\'s words', () => {
  it('has a judgement and a threat for every verdict, all different', () => {
    for (const verdict of VERDICTS) {
      expect(WYRM_WORDS[verdict].judgement.length).toBeGreaterThan(0);
      expect(WYRM_WORDS[verdict].threat.length).toBeGreaterThan(0);
    }
    expect(new Set(VERDICTS.map((v) => WYRM_WORDS[v].judgement)).size).toBe(5);
    expect(new Set(VERDICTS.map((v) => WYRM_WORDS[v].threat)).size).toBe(5);
  });

  it('names the outcome of the judgement', () => {
    expect(judgementLine('impressed')).toContain('challenge');
    expect(judgementLine('bored')).toContain('Lava Rush');
    expect(judgementLine('coinToss')).toContain('coin');
  });
});
