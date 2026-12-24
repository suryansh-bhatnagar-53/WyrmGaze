import Phaser from 'phaser';
import { ATLASES, AUDIO_LIST_FILE, AUDIO_LIST_KEY, FONTS, LOGO_ATLAS, atlasFrameLists, readAtlasFrames } from '../assets/manifest';
import { fullScreenAvailable, GAME_HEIGHT, GAME_WIDTH } from '../display';
import { startShaderWarmUp, type ShaderWarmUp } from '../render/shaderWarmUp';
import { SceneKey } from '../sceneKeys';
import { saves } from '../storage/saveStore';
import { addMissingFonts } from '../ui/fallbackFont';
import { addText } from '../ui/text';

/**
 * Boot, step 1: "Press any key".
 * Browsers keep sound blocked until the player interacts with the page, so
 * this first key press or click is what lets music play later. Phaser resumes
 * its audio context on that interaction by itself.
 *
 * Before the prompt it loads only the atlases, the fonts, the logo (the next screen) and
 * the audio list (about 36 KB over the wire; bootFiles() in the manifest), so the first
 * screen appears fast. The key press then launches AssetScene, which loads everything
 * else in the background: first the logo's sting and the title screen, then the rest.
 */
export class BootScene extends Phaser.Scene {
  private leaving = false;
  private warmUp: ShaderWarmUp | null = null;

  constructor() {
    super(SceneKey.Boot);
  }

  // init() runs on every start; the constructor runs only once per game.
  init(): void {
    this.leaving = false;
    this.warmUp = null;
  }

  // Phaser runs create() once everything queued here has loaded (or failed: the game then
  // draws placeholder art and stays silent rather than stopping).
  preload(): void {
    // Each atlas as its image plus its frame list, each list once (create() puts them together):
    // seven glow layers share their base sheet's list, and load.atlas() would fetch a shared list
    // once per atlas, seven extra requests before the prompt (phase 7).
    for (const frames of atlasFrameLists()) this.load.json(frames, frames);
    for (const atlas of Object.values(ATLASES)) this.load.image(atlas.key, atlas.image);
    for (const font of Object.values(FONTS)) this.load.bitmapFont(font.key, font.image, font.data);
    this.load.atlas(LOGO_ATLAS.key, LOGO_ATLAS.image, LOGO_ATLAS.frames);
    this.load.json(AUDIO_LIST_KEY, AUDIO_LIST_FILE);
  }

  create(): void {
    this.addAtlasFrames();
    // Text in a font that failed to load would stop the game, so it gets a rough stand-in.
    const missing = addMissingFonts(this);
    if (import.meta.env.DEV && missing.length > 0) {
      console.warn(`[WyrmGaze dev] fonts failed to load, drawn with a stand-in: ${missing.join(', ')}`);
    }

    const prompt = addText(this, GAME_WIDTH / 2, GAME_HEIGHT / 2, 'PRESS ANY KEY', 'heading').setOrigin(0.5);
    this.tweens.add({ targets: prompt, alpha: 0.25, duration: 700, yoyo: true, repeat: -1 });
    // Every shader program the game uses is asked for behind the prompt, once it shows, a few at a
    // time, so none compiles in the middle of play.
    this.warmUp = startShaderWarmUp(this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.warmUp?.destroy());

    this.input.keyboard?.once(Phaser.Input.Keyboard.Events.ANY_KEY_DOWN, () => this.next());
    this.input.once(Phaser.Input.Events.POINTER_UP, () => this.next());
  }

  override update(): void {
    this.warmUp?.update();
  }

  /**
   * Gives each atlas image its frames from its frame list (preload()). An image whose list failed
   * to load or is broken is removed: drawn whole it would look like a bug, and every scene already
   * copes with a missing atlas (as when load.atlas() failed).
   */
  private addAtlasFrames(): void {
    for (const atlas of Object.values(ATLASES)) {
      if (!this.textures.exists(atlas.key)) continue;
      const frames = readAtlasFrames(this.cache.json.get(atlas.frames));
      if (!frames) {
        this.textures.remove(atlas.key);
        continue;
      }
      const texture = this.textures.get(atlas.key);
      for (const { name, x, y, w, h } of frames) texture.add(name, 0, x, y, w, h);
    }
  }

  private next(): void {
    // A key and a click in the same frame must not start the logo twice.
    if (this.leaving) return;
    this.leaving = true;
    // Full screen saved as on: asked for again now, because a browser only allows it after a key
    // press or a click (Options → Display; Milestone 5, D13).
    if (saves().settings.fullScreen && fullScreenAvailable(this.game) && !this.scale.isFullscreen) this.scale.startFullscreen();
    // After the key press, so sound decoded in the background can play at once.
    if (!this.scene.isActive(SceneKey.Asset)) this.scene.launch(SceneKey.Asset);
    this.scene.start(SceneKey.Logo);
  }
}
