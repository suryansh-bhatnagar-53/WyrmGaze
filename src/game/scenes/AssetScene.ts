import Phaser from 'phaser';
import {
  AUDIO_LIST_KEY,
  ambienceKey,
  caveAmbience,
  caveEffects,
  caveMusic,
  commonSounds,
  landSurface,
  mazeImages,
  musicKey,
  readAudioList,
  type AudioList,
  type SoundFile,
} from '../assets/manifest';
import { AMBIENCE_VOLUME, LoopChannel, MUSIC_VOLUME } from '../audio/music';
import { mazeAssetInfoFor } from '../content';
import { SceneKey } from '../sceneKeys';

/** A maze's art: still coming, ready, or failed (then the maze draws its placeholder blocks). */
export type MazeArtState = 'loading' | 'ready' | 'failed';

/**
 * An invisible scene that owns loading and music (architecture rule 4: one scene per screen,
 * plus this one). BootScene launches it after "Press any key", and it never stops.
 *
 * Why a scene: a scene's loader, tweens and update() only run while the scene runs. Screens come
 * and go, so a download, or a music fade, started by one screen would die with it. This scene
 * outlives them all.
 *
 * What it loads, in the background:
 * - straight away: the effects every maze and menu uses;
 * - prefetchMaze(): a maze's four art layers, its music, ambience, alert and footsteps. The run's
 *   order is known when it starts, so IntroScene asks for maze 1, and each maze asks for the next
 *   one while it is played.
 * Only the current and next caves' music and ambience stay decoded (a decoded track is about
 * 25 MB of memory); older ones are released and downloaded again if ever needed.
 */
export class AssetScene extends Phaser.Scene {
  /** One track at a time, with the fade rule. */
  music!: LoopChannel;
  /** The cave's ambience: only inside a maze. */
  ambience!: LoopChannel;
  /** Null if audio.json failed to load or is broken: the game then runs silent. */
  private audioList: AudioList | null = null;
  private readonly mazeArt = new Map<string, { state: MazeArtState; readonly pending: Set<string> }>();
  private readonly soundsQueued = new Set<string>();

  constructor() {
    super(SceneKey.Asset);
  }

  create(): void {
    this.music = new LoopChannel(this, MUSIC_VOLUME);
    this.ambience = new LoopChannel(this, AMBIENCE_VOLUME);
    this.audioList = readAudioListOrNull(this.cache.json.get(AUDIO_LIST_KEY));

    this.load.on(Phaser.Loader.Events.FILE_COMPLETE, (key: string) => this.fileDone(key, true));
    this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, (file: Phaser.Loader.File) => this.fileDone(file.key, false));
    this.load.on(Phaser.Loader.Events.COMPLETE, () => this.settleMazeArt());

    if (this.audioList) this.queueSounds(commonSounds(this.audioList));
    this.load.start();
  }

  override update(): void {
    this.music.update();
    this.ambience.update();
  }

  /** Starts downloading a maze's art and sounds (only what isn't loaded or on its way already). */
  prefetchMaze(mazeId: string): void {
    if (!this.mazeArt.has(mazeId)) {
      const pending = new Set<string>();
      for (const image of mazeImages(mazeId)) {
        if (this.textures.exists(image.key)) continue;
        pending.add(image.key);
        this.load.image(image.key, image.file);
      }
      this.mazeArt.set(mazeId, { state: pending.size === 0 ? 'ready' : 'loading', pending });
    }
    const list = this.audioList;
    if (list) {
      const info = mazeAssetInfoFor(mazeId);
      this.queueSounds([caveMusic(list, info.audioKey), caveAmbience(list, info.audioKey), ...caveEffects(list, info)]);
    }
    // Starting a loader that is already running does nothing: new files join the current batch.
    this.load.start();
  }

  /**
   * A maze starts: its files first, then the next maze's (so they don't share the bandwidth),
   * and every other cave's music and ambience is released.
   */
  enterMaze(mazeId: string, nextMazeId: string | null): void {
    this.prefetchMaze(mazeId);
    if (nextMazeId !== null) {
      if (this.load.isLoading()) this.load.once(Phaser.Loader.Events.COMPLETE, () => this.prefetchMaze(nextMazeId));
      else this.prefetchMaze(nextMazeId);
    }
    this.releaseCaveAudio([mazeId, nextMazeId]);
  }

  /** Never prefetched counts as loading: call prefetchMaze() or enterMaze() first. */
  mazeArtState(mazeId: string): MazeArtState {
    return this.mazeArt.get(mazeId)?.state ?? 'loading';
  }

  /** A cave's footstep surfaces (audio.json "footsteps"), or null when the game has no audio. */
  footstepSurfaces(audioKey: string): { readonly land: string; readonly water: string } | null {
    const list = this.audioList;
    return list ? { land: landSurface(list, audioKey), water: list.footsteps.onWaterTiles } : null;
  }

  private queueSounds(sounds: readonly SoundFile[]): void {
    for (const sound of sounds) {
      // The loader skips a key that is cached or queued without firing any event, so skip those here.
      if (this.cache.audio.exists(sound.key) || this.soundsQueued.has(sound.key)) continue;
      this.soundsQueued.add(sound.key);
      // Two URLs (ogg, mp3): Phaser picks the first one this browser can play.
      this.load.audio(sound.key, [...sound.files]);
    }
  }

  private fileDone(key: string, loaded: boolean): void {
    this.soundsQueued.delete(key);
    for (const art of this.mazeArt.values()) {
      if (!art.pending.delete(key)) continue;
      if (!loaded) art.state = 'failed';
      else if (art.pending.size === 0 && art.state === 'loading') art.state = 'ready';
    }
  }

  /**
   * Safety net when a batch ends: a file that failed to *decode* fires neither FILE_COMPLETE nor
   * FILE_LOAD_ERROR, so any layer still missing now has failed.
   */
  private settleMazeArt(): void {
    for (const art of this.mazeArt.values()) {
      if (art.state !== 'loading') continue;
      art.state = [...art.pending].every((key) => this.textures.exists(key)) ? 'ready' : 'failed';
      art.pending.clear();
    }
    this.soundsQueued.clear();
  }

  /** Removes decoded music and ambience of every cave except these mazes' (and what still plays). */
  private releaseCaveAudio(keepMazeIds: readonly (string | null)[]): void {
    const list = this.audioList;
    if (!list) return;
    const keep = new Set([...this.music.keysInUse(), ...this.ambience.keysInUse()]);
    for (const mazeId of keepMazeIds) {
      if (mazeId === null) continue;
      const { audioKey } = mazeAssetInfoFor(mazeId);
      keep.add(musicKey(audioKey));
      keep.add(ambienceKey(audioKey));
    }
    for (const audioKey of Object.keys(list.music)) {
      for (const key of [musicKey(audioKey), ambienceKey(audioKey)]) {
        // A sound that is playing keeps its own copy of the data, so this only frees the cache's.
        if (!keep.has(key) && this.cache.audio.exists(key)) this.cache.audio.remove(key);
      }
    }
  }
}

/** The AssetScene, from any scene. */
export function assetsOf(scene: Phaser.Scene): AssetScene {
  const assets = scene.scene.get(SceneKey.Asset);
  if (!(assets instanceof AssetScene)) throw new Error('AssetScene is not in the scene list');
  return assets;
}

function readAudioListOrNull(json: unknown): AudioList | null {
  try {
    return readAudioList(json);
  } catch (error) {
    console.warn('No audio:', error);
    return null;
  }
}
