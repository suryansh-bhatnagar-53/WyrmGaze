import Phaser from 'phaser';
import { LOGO_ATLAS, LOGO_STING_SFX } from '../assets/manifest';
import { playSfx } from '../audio/sfx';
import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../display';
import { logoMoment, readFrameDurations } from '../logoTimeline';
import { SceneKey } from '../sceneKeys';
import { saves } from '../storage/saveStore';
import { onConfirm } from '../ui/menu';
import { addText } from '../ui/text';

/**
 * How long the logo waits, on a black screen, for its sting to arrive (it loads right after "Press
 * any key"; 33 KB). After that the logo plays without it rather than keep the player waiting.
 */
const STING_WAIT_MS = 1000;

/**
 * Boot, step 2: the SURYABIT GAMES logo, its torch flickering to the sting (logoTimeline.ts).
 * Enter skips it: to the disclaimer on the first visit, and straight to the title on later visits
 * (the disclaimer has been read once; Milestone 5, D7).
 */
export class LogoScene extends Phaser.Scene {
  private leaving = false;
  /** When this screen opened, and when the logo itself started (null while waiting for the sting). */
  private openedAt = 0;
  private startedAt: number | null = null;
  private frameDurations: number[] = [];
  // The `!` tells TypeScript these are set in create(), before update() runs.
  private logo!: Phaser.GameObjects.Image | Phaser.GameObjects.BitmapText;

  constructor() {
    super(SceneKey.Logo);
  }

  init(): void {
    this.leaving = false;
    this.startedAt = null;
  }

  create(): void {
    this.openedAt = this.time.now;
    this.logo = this.createLogo().setAlpha(0);
    onConfirm(this, () => this.next(!saves().firstLaunch));
  }

  /** The flicker frames; if their files failed to load, the studio's name in text instead. */
  private createLogo(): Phaser.GameObjects.Image | Phaser.GameObjects.BitmapText {
    if (this.textures.exists(LOGO_ATLAS.key)) {
      try {
        // Phaser keeps the atlas JSON's `meta` (with the durations) as the texture's customData.meta.
        const { customData } = this.textures.get(LOGO_ATLAS.key);
        this.frameDurations = readFrameDurations('meta' in customData ? customData.meta : undefined);
        return this.add.image(0, 0, LOGO_ATLAS.key, this.flickerFrame(0)).setOrigin(0);
      } catch (error) {
        if (import.meta.env.DEV) console.warn('[WyrmGaze dev] the logo flicker:', error);
      }
    }
    this.frameDurations = [1000];
    return addText(this, GAME_WIDTH / 2, GAME_HEIGHT / 2, 'SURYABIT GAMES', 'heading', COLORS.highlight).setOrigin(0.5);
  }

  override update(time: number): void {
    if (this.leaving) return;
    if (this.startedAt === null) {
      const stingReady = this.cache.audio.exists(LOGO_STING_SFX);
      if (!stingReady && time - this.openedAt < STING_WAIT_MS) return;
      // The match strikes as the logo starts: the sting and the picture share one clock.
      playSfx(this, LOGO_STING_SFX);
      this.startedAt = time;
    }

    const moment = logoMoment(time - this.startedAt, this.frameDurations);
    this.logo.setAlpha(moment.alpha);
    if (this.logo instanceof Phaser.GameObjects.Image) this.logo.setFrame(this.flickerFrame(moment.frame));
    if (moment.done) this.next(false);
  }

  private flickerFrame(index: number): string {
    return `flicker${index}`;
  }

  /** `skipDisclaimer`: Enter on a later visit goes straight to the title. */
  private next(skipDisclaimer: boolean): void {
    // The end of the logo and Enter could both come; move on only once.
    if (this.leaving) return;
    this.leaving = true;
    this.scene.start(skipDisclaimer ? SceneKey.Title : SceneKey.Disclaimer);
  }
}
