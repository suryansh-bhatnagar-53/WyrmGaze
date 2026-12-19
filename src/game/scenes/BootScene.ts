import Phaser from 'phaser';
import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../display';
import { SceneKey } from '../sceneKeys';
import { addText } from '../ui/text';

/**
 * Boot, step 1: "Press any key".
 * Browsers keep sound blocked until the player interacts with the page, so
 * this first key press or click is what lets music play later. Phaser resumes
 * its audio context on that interaction by itself.
 * Milestone 3 also loads the atlases and audio here.
 */
export class BootScene extends Phaser.Scene {
  private leaving = false;

  constructor() {
    super(SceneKey.Boot);
  }

  // init() runs on every start; the constructor runs only once per game.
  init(): void {
    this.leaving = false;
  }

  create(): void {
    const prompt = addText(this, GAME_WIDTH / 2, GAME_HEIGHT / 2, 'PRESS ANY KEY', 'title')
      .setOrigin(0.5)
      .setColor(COLORS.text);
    this.tweens.add({ targets: prompt, alpha: 0.25, duration: 700, yoyo: true, repeat: -1 });

    this.input.keyboard?.once(Phaser.Input.Keyboard.Events.ANY_KEY_DOWN, () => this.next());
    this.input.once(Phaser.Input.Events.POINTER_UP, () => this.next());
  }

  private next(): void {
    // A key and a click in the same frame must not start the logo twice.
    if (this.leaving) return;
    this.leaving = true;
    this.scene.start(SceneKey.Logo);
  }
}
