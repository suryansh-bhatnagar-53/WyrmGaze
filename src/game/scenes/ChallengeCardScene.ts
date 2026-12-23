import Phaser from 'phaser';
import { withChallenge, withTrial, type RunState } from '../../core/run';
import type { ChallengeId } from '../../core/runShape';
import { SFX } from '../assets/manifest';
import { playSfx } from '../audio/sfx';
import { cardText, type PickedBy } from '../cardText';
import { onDebugKey, showDebugHint, type DebugKey } from '../input/debugKeys';
import { SceneKey } from '../sceneKeys';
import { createCard, type CardContent } from '../ui/card';
import type { LadderSceneData } from './LadderScene';

/** Both cards (and the coin toss) get the run, to hand on to the final trial. */
export interface CardSceneData {
  run: RunState;
  /** How the trial was picked (by the Wyrm's mood or the coin): the Wyrm's words follow it. */
  pickedBy: PickedBy;
}

/** Dev keys 1/2/3 on this card: each challenge, whatever the run drew. */
const DEV_CHALLENGE_KEYS: readonly [DebugKey, ChallengeId][] = [
  ['ONE', 'the-gaze'],
  ['TWO', 'lights-out'],
  ['THREE', 'sealed-gate'],
];

/**
 * The challenge card: the Wyrm names its challenge for the final trial (the run's challenge,
 * drawn from its seed), laughing (ASSETS.md: wyrm_laugh plays again when a challenge card is
 * revealed).
 */
export class ChallengeCardScene extends Phaser.Scene {
  constructor() {
    super(SceneKey.ChallengeCard);
  }

  create(data: CardSceneData): void {
    let run = data.run;
    const contentFor = (challenge: ChallengeId): CardContent => ({
      trial: challenge,
      text: cardText(challenge, data.pickedBy),
    });
    playSfx(this, SFX.wyrmLaugh);
    const card = createCard(this, contentFor(run.challenge), () => {
      // Down the ladder to the final trial.
      const ladderData: LadderSceneData = { run: withTrial(run, 'challenge') };
      this.scene.start(SceneKey.Ladder, ladderData);
    });

    showDebugHint(this, 236, '1 The Gaze  2 Lights Out  3 Sealed Gate');
    for (const [key, challenge] of DEV_CHALLENGE_KEYS) {
      onDebugKey(this, key, () => {
        run = withChallenge(run, challenge);
        card.show(contentFor(challenge));
      });
    }
  }
}
