/**
 * What the cards before the final trial say: the trial's name, the Wyrm's words and one rule line
 * (Suryansh's D11 wordings, approved 2026-12-23). No Phaser, so it is unit-tested
 * (tests/game/cardText.test.ts): every line fits the screen, and the words follow how the trial
 * was picked.
 */
import type { ChallengeId } from '../core/runShape';
import type { Judgement } from '../core/scoring';
import { LAVA_RUSH_COUNTDOWN_MS } from '../core/tuning';

/** The four trials a card can show: a challenge, or Lava Rush. */
export type CardTrial = ChallengeId | 'lavaRush';

/**
 * How the trial was picked: by the Wyrm's mood (impressed: a challenge; bored: Lava Rush) or by
 * the coin. Lava Rush plays the same either way; only the words differ (Decisions log, 2026-12-21).
 */
export type PickedBy = 'mood' | 'coin';

/**
 * The widest line a card may show, in game pixels: 420 of the 480 px screen. The tests measure every
 * line in the real fonts (the title in the heading font, the words and rule in Wyrm 6).
 */
export const CARD_LINE_MAX_PX = 420;

export interface CardText {
  /** The trial's name, as the card's title. */
  readonly title: string;
  /** The Wyrm speaking, in quotes. */
  readonly words: string;
  /** The one rule the player must remember. */
  readonly rule: string;
}

const TITLES: Record<CardTrial, string> = {
  'the-gaze': 'THE GAZE',
  'lights-out': 'LIGHTS OUT',
  'sealed-gate': 'SEALED GATE',
  lavaRush: 'LAVA RUSH',
};

const RULE_LINES: Record<CardTrial, string> = {
  'the-gaze': 'When the eyes open, the hatchlings bow. Move, and they all come.',
  'lights-out': 'The torches die. Find the glowing exit; listen for the hunters.',
  'sealed-gate': 'The exit is sealed. Take both runes to break it, then get out.',
  // The number comes from the rules, so the card can't promise a different countdown.
  lavaRush: `Study the cave. Your first step starts the ${LAVA_RUSH_COUNTDOWN_MS / 1000}-second countdown.`,
};

/**
 * After "bored" the Wyrm wants the run over fast, not the hero dead: Lava Rush is winnable
 * (about 10% to spare on the shortest route), so it says "be gone", not "die".
 */
const WYRM_WORDS: Record<'challenge' | 'lavaRush', Record<PickedBy, string>> = {
  challenge: {
    mood: 'Ha! You walk well, little slayer. Now walk by my rules.',
    coin: 'The eye has it. Now you play my game.',
  },
  lavaRush: {
    mood: 'You bore me. Outrun my fire, and be gone.',
    coin: 'The flame has it. Run, little slayer.',
  },
};

export function cardText(trial: CardTrial, pickedBy: PickedBy): CardText {
  const words = WYRM_WORDS[trial === 'lavaRush' ? 'lavaRush' : 'challenge'][pickedBy];
  return { title: TITLES[trial], words: `"${words}"`, rule: RULE_LINES[trial] };
}

/** The mood picked the trial when the Wyrm was impressed or bored; otherwise the coin did. */
export function pickedByFor(judgement: Judgement): PickedBy {
  return judgement === 'coinToss' ? 'coin' : 'mood';
}
