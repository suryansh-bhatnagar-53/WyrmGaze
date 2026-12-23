import { describe, expect, it } from 'vitest';
import { LAVA_RUSH_COUNTDOWN_MS } from '../../src/core/tuning';
import { CARD_LINE_MAX_PX, cardText, pickedByFor, type CardTrial, type PickedBy } from '../../src/game/cardText';
import { widthIn } from './gameFonts';

const TRIALS: readonly CardTrial[] = ['the-gaze', 'lights-out', 'sealed-gate', 'lavaRush'];
const PICKS: readonly PickedBy[] = ['mood', 'coin'];

describe('card text', () => {
  it('fits every line on the screen in the real fonts, for every trial and either pick', () => {
    for (const trial of TRIALS) {
      for (const pickedBy of PICKS) {
        const text = cardText(trial, pickedBy);
        const lines = [
          { line: text.title, width: widthIn('heading', text.title) },
          { line: text.words, width: widthIn('ui', text.words) },
          { line: text.rule, width: widthIn('ui', text.rule) },
        ];
        for (const { line, width } of lines) {
          expect(line.length, `${trial} / ${pickedBy}: ${line}`).toBeGreaterThan(0);
          expect(width, `${trial} / ${pickedBy}: ${line}`).toBeLessThanOrEqual(CARD_LINE_MAX_PX);
        }
      }
    }
  });

  it("speaks the approved words, picked by the trial's side and how it was picked", () => {
    for (const challenge of ['the-gaze', 'lights-out', 'sealed-gate'] as const) {
      expect(cardText(challenge, 'mood').words).toBe('"Ha! You walk well, little slayer. Now walk by my rules."');
      expect(cardText(challenge, 'coin').words).toBe('"The eye has it. Now you play my game."');
    }
    expect(cardText('lavaRush', 'mood').words).toBe('"You bore me. Outrun my fire, and be gone."');
    expect(cardText('lavaRush', 'coin').words).toBe('"The flame has it. Run, little slayer."');
  });

  it('names each trial and gives its approved rule line', () => {
    expect(TRIALS.map((trial) => cardText(trial, 'mood').title)).toEqual(['THE GAZE', 'LIGHTS OUT', 'SEALED GATE', 'LAVA RUSH']);
    expect(cardText('the-gaze', 'coin').rule).toBe('When the eyes open, the hatchlings bow. Move, and they all come.');
    expect(cardText('lights-out', 'coin').rule).toBe('The torches die. Find the glowing exit; listen for the hunters.');
    expect(cardText('sealed-gate', 'coin').rule).toBe('The exit is sealed. Take both runes to break it, then get out.');
    expect(cardText('lavaRush', 'coin').rule).toBe('Study the cave. Your first step starts the 5-second countdown.');
  });

  it("promises the rules' own countdown on the Lava Rush card", () => {
    expect(cardText('lavaRush', 'mood').rule).toContain(`the ${LAVA_RUSH_COUNTDOWN_MS / 1000}-second countdown`);
  });

  it('counts impressed and bored as the mood, and the middle as the coin', () => {
    expect(pickedByFor('impressed')).toBe('mood');
    expect(pickedByFor('bored')).toBe('mood');
    expect(pickedByFor('coinToss')).toBe('coin');
  });
});
