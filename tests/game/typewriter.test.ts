import { describe, expect, it } from 'vitest';
import { TEXT_SPEEDS } from '../../src/core/save';
import { CHARS_PER_SECOND, charsShown, typedLines, typingMs } from '../../src/game/typewriter';

describe('the typewriter', () => {
  it('shows nothing at the start and everything at the end', () => {
    expect(charsShown(20, 0, 'normal')).toBe(0);
    expect(charsShown(20, 500, 'normal')).toBe(20); // 40 a second: 20 letters in 0.5 s
    expect(charsShown(20, 10_000, 'slow')).toBe(20);
  });

  it('shows one more letter every 1/speed of a second', () => {
    expect(charsShown(100, 24, 'normal')).toBe(0);
    expect(charsShown(100, 25, 'normal')).toBe(1);
    expect(charsShown(100, 1000, 'fast')).toBe(80);
    expect(charsShown(100, 1000, 'slow')).toBe(20);
  });

  it('is instant at "instant"', () => {
    expect(charsShown(37, 0, 'instant')).toBe(37);
    expect(typingMs(['Not one step wasted.'], 'instant')).toBe(0);
  });

  it('gets slower down the list of speeds', () => {
    const speeds = TEXT_SPEEDS.map((speed) => CHARS_PER_SECOND[speed]);
    expect([...speeds].sort((a, b) => b - a)).toEqual(speeds);
  });

  it('types lines one after the other', () => {
    const lines = ['Hello', 'there'];
    expect(typedLines(lines, 0, 'slow')).toEqual(['', '']);
    expect(typedLines(lines, 150, 'slow')).toEqual(['Hel', '']); // 3 letters
    expect(typedLines(lines, 350, 'slow')).toEqual(['Hello', 'th']); // 7 letters
    expect(typedLines(lines, typingMs(lines, 'slow'), 'slow')).toEqual(lines);
    expect(typedLines(lines, typingMs(lines, 'slow') - 50, 'slow')).not.toEqual(lines);
  });

  it('never shows more than the line, or less than nothing', () => {
    expect(typedLines(['ab'], -100, 'fast')).toEqual(['']);
    expect(typedLines(['ab'], Number.POSITIVE_INFINITY, 'fast')).toEqual(['ab']);
  });

  it("types the Verdict screen's longest case in a few seconds at normal speed", () => {
    // Six lines of about 40 letters: about 6 s at 40 a second, and Enter shows them at once.
    const sixLines = Array.from({ length: 6 }, () => 'x'.repeat(40));
    expect(typingMs(sixLines, 'normal')).toBe(6000);
    expect(typingMs(sixLines, 'fast')).toBe(3000);
  });
});
