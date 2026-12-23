import Phaser from 'phaser';
import type { GameSound } from './sfx';

/** The music rule: the old track fades out over 0.8 s, then the new one fades in over 1 s. */
const FADE_OUT_MS = 800;
const FADE_IN_MS = 1000;

/**
 * One looping channel: the music, or the cave's ambience. At most one track plays at a time.
 *
 * play(key) asks for a track. The track playing now fades out first; the new one fades in once
 * that has finished *and* the new track has loaded (update() checks every frame), so a track
 * that is still downloading simply starts late, with its fade-in.
 *
 * The channels live in AssetScene, which never stops, so a fade carries on across screens.
 */
export class LoopChannel {
  private current: { readonly key: string; readonly sound: GameSound } | null = null;
  /** The previous track, on its way out. */
  private fadingOut: GameSound | null = null;
  private fadeIn: Phaser.Tweens.Tween | null = null;
  private wanted: string | null = null;
  private paused = false;
  private rate = 1;
  /** 1, or less while ducked (the ambience during the lava). */
  private level = 1;

  /** `volume`: the channel's volume (audio/mix.ts: its level × the player's slider). */
  constructor(
    private readonly scene: Phaser.Scene,
    private volume: number,
  ) {}

  /** The player moved this channel's slider: the track playing follows at once. */
  setVolume(volume: number): void {
    // Any change to the save re-applies the settings: only a real change may cut a fade short.
    if (volume === this.volume) return;
    this.volume = volume;
    this.setLevel(this.level);
  }

  /** Plays this track (looping). Asking for the track that is already playing changes nothing. */
  play(key: string): void {
    this.wanted = key;
    if (this.current?.key !== key) this.fadeOutCurrent();
  }

  /** Fades the track out and plays nothing. Also ends a pause, so the next play() starts normally. */
  stop(): void {
    this.wanted = null;
    this.paused = false;
    this.fadeOutCurrent();
  }

  pause(): void {
    this.paused = true;
    this.current?.sound.pause();
  }

  resume(): void {
    this.paused = false;
    this.current?.sound.resume();
  }

  /** Playback speed: 1.12 during the lava panic, 1 otherwise. */
  setRate(rate: number): void {
    this.rate = rate;
    this.current?.sound.setRate(rate);
  }

  /** Volume as a share of the channel's volume: 0.5 ducks it. */
  setLevel(level: number): void {
    this.level = level;
    if (!this.current) return;
    this.fadeIn?.stop();
    this.fadeIn = null;
    this.current.sound.setVolume(this.volume * level);
  }

  /** The tracks this channel still needs (so AssetScene doesn't release them). */
  keysInUse(): string[] {
    return [this.current?.key, this.fadingOut?.key, this.wanted ?? undefined].filter((key) => key !== undefined);
  }

  /** Nothing plays, fades out or waits to start. */
  isQuiet(): boolean {
    return !this.current && !this.fadingOut && this.wanted === null;
  }

  /**
   * Plays a track once (no loop), from `atS` seconds in, at once and at full volume: no fade-in,
   * because the intro's soundtrack must start on the video's frame. Only on a quiet channel (the music
   * rule still holds: the old track has faded out); returns whether it started. stop() fades it out
   * like any track; at its end it is let go by itself.
   */
  playOnce(key: string, atS = 0): boolean {
    if (!this.isQuiet() || !this.scene.cache.audio.exists(key)) return false;
    this.paused = false;
    const sound = this.scene.sound.add(key, { loop: false, volume: this.volume * this.level, rate: this.rate });
    sound.play({ seek: atS });
    this.current = { key, sound };
    sound.once(Phaser.Sound.Events.COMPLETE, () => {
      if (this.current?.sound !== sound) return;
      this.current = null;
      destroySound(sound);
    });
    return true;
  }

  /** How far into the track playing now, in seconds (it stays put while paused); null when none plays. */
  position(): number | null {
    return this.current ? this.current.sound.seek : null;
  }

  /** Moves the track playing (or paused) now to `seconds` in. */
  seek(seconds: number): void {
    this.current?.sound.setSeek(seconds);
  }

  /** Called every frame by AssetScene: starts the wanted track once it can. */
  update(): void {
    if (this.paused || this.fadingOut || this.current || this.wanted === null) return;
    if (!this.scene.cache.audio.exists(this.wanted)) return;

    const sound = this.scene.sound.add(this.wanted, { loop: true, volume: 0, rate: this.rate });
    sound.play();
    this.current = { key: this.wanted, sound };
    this.fadeIn = this.scene.tweens.add({ targets: sound, volume: this.volume * this.level, duration: FADE_IN_MS });
  }

  private fadeOutCurrent(): void {
    if (!this.current) return;
    const { sound } = this.current;
    this.current = null;
    this.fadeIn?.stop();
    this.fadeIn = null;
    // Two quick changes in a row: the older track, already fading, just stops (and its fade
    // tween goes too, so it isn't destroyed twice).
    if (this.fadingOut) {
      this.scene.tweens.killTweensOf(this.fadingOut);
      destroySound(this.fadingOut);
    }
    this.fadingOut = sound;
    this.scene.tweens.add({
      targets: sound,
      volume: 0,
      duration: FADE_OUT_MS,
      onComplete: () => {
        destroySound(sound);
        if (this.fadingOut === sound) this.fadingOut = null;
      },
    });
  }
}

function destroySound(sound: GameSound): void {
  sound.stop();
  sound.destroy();
}
