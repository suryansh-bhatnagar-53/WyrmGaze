import Phaser from 'phaser';
import { ATLASES, AUDIO_LIST_FILE, AUDIO_LIST_KEY } from '../assets/manifest';
import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../display';
import { SceneKey } from '../sceneKeys';
import { addText } from '../ui/text';

/**
 * Boot, step 1: "Press any key".
 * Browsers keep sound blocked until the player interacts with the page, so
 * this first key press or click is what lets music play later. Phaser resumes
 * its audio context on that interaction by itself.
 *
 * Before the prompt it loads only the atlases and the audio list (about 11 KB;
 * bootFiles() in the manifest), so the first screen appears fast. The key press
 * then launches AssetScene, which loads everything else in the background,
 * including the ladder between mazes.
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

  // Phaser runs create() once everything queued here has loaded (or failed: the game then
  // draws placeholder art and stays silent rather than stopping).
  preload(): void {
    for (const atlas of Object.values(ATLASES)) this.load.atlas(atlas.key, atlas.image, atlas.frames);
    this.load.json(AUDIO_LIST_KEY, AUDIO_LIST_FILE);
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
    // After the key press, so sound decoded in the background can play at once.
    if (!this.scene.isActive(SceneKey.Asset)) this.scene.launch(SceneKey.Asset);
    this.scene.start(SceneKey.Logo);
  }
}
