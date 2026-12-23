import Phaser from 'phaser';
import type { LayoutKind } from '../../core/maze';
import {
  AUDIO_LIST_KEY,
  LADDER_ATLASES,
  LADDER_IMAGES,
  LADDER_SPEC,
  ambienceKey,
  caveAmbience,
  caveEffects,
  caveMusic,
  commonSounds,
  demoImages,
  ladderSounds,
  landSurface,
  mazeArtId,
  mazeImages,
  musicKey,
  readAudioList,
  type AudioList,
  type SoundFile,
} from '../assets/manifest';
import { MAZE_LAYER_XHR, MazeArtLedger, type MazeArtState } from '../assets/mazeArtLedger';
import { applyAudio } from '../audio/applyAudio';
import { mixFor } from '../audio/mix';
import { LoopChannel } from '../audio/music';
import { allDemoMazes, mazeAssetInfoFor } from '../content';
import { SceneKey } from '../sceneKeys';
import { saves } from '../storage/saveStore';

/**
 * An invisible scene that owns loading and music (architecture rule 4: one scene per screen,
 * plus this one). BootScene launches it after "Press any key", and it never stops.
 *
 * Why a scene: a scene's loader, tweens and update() only run while the scene runs. Screens come
 * and go, so a download, or a music fade, started by one screen would die with it. This scene
 * outlives them all.
 *
 * What it loads, in the background:
 * - straight away: the ladder between mazes (LadderScene: its art, ladder.json and sounds, about
 *   90 KB of images), then the effects every maze and menu uses, then the cards' demo mazes;
 * - prefetchMaze(): a maze's four art layers, its music, ambience, alert and footsteps. The run's
 *   order is known when it starts, so IntroScene asks for maze 1, and each maze asks for the next
 *   one while it is played.
 * Only the current and next caves' music and ambience stay decoded (a decoded track is about
 * 25 MB of memory); older ones are released and downloaded again if ever needed.
 * Anything that failed to load is tried again the next time it is asked for: sounds and the
 * ladder's files (dropped from filesQueued when they fail) and maze art (MazeArtLedger). A maze
 * layer's request fails after 10 s (MAZE_LAYER_XHR), so a server that never answers can't keep
 * a maze, or the ladder waiting for it, waiting for ever.
 */
export class AssetScene extends Phaser.Scene {
  /** One track at a time, with the fade rule. */
  music!: LoopChannel;
  /** The cave's ambience: only inside a maze. */
  ambience!: LoopChannel;
  /** Null if audio.json failed to load or is broken: the game then runs silent. */
  private audioList: AudioList | null = null;
  /** Each maze's art: loading, ready or failed (and retried when asked for again). */
  private readonly mazeArt = new MazeArtLedger();
  /** Sounds and ladder files on their way (the loader skips a queued key without a word). */
  private readonly filesQueued = new Set<string>();

  constructor() {
    super(SceneKey.Asset);
  }

  create(): void {
    // The player's volume settings (audio/mix.ts): now, and after every change to the save.
    const mix = mixFor(saves().settings);
    this.music = new LoopChannel(this, mix.music);
    this.ambience = new LoopChannel(this, mix.ambience);
    applyAudio(this.sound, this, saves().settings);
    const stopListening = saves().onChange((save) => applyAudio(this.sound, this, save.settings));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, stopListening);
    this.audioList = readAudioListOrNull(this.cache.json.get(AUDIO_LIST_KEY));

    const isLoaded = (key: string): boolean => this.textures.exists(key);
    this.load.on(Phaser.Loader.Events.FILE_COMPLETE, (key: string) => {
      this.filesQueued.delete(key);
      this.mazeArt.fileLoaded(key);
    });
    this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, (file: Phaser.Loader.File) => {
      this.filesQueued.delete(file.key);
      this.mazeArt.fileFailed(file.key);
    });
    // The safety net at the end of every batch (a file that fails to decode fires no event).
    this.load.on(Phaser.Loader.Events.COMPLETE, () => {
      this.mazeArt.batchEnded(isLoaded);
      this.filesQueued.clear();
    });

    // The ladder first: it is small, and it is the first thing after maze 1.
    this.loadLadder();
    if (this.audioList) this.queueSounds(commonSounds(this.audioList));
    // The cards' demo mazes (about 190 KB): not needed until after maze 5.
    this.loadDemos();
    this.load.start();
  }

  /**
   * Queues whatever the cards' demo mazes still lack (all of them, the first time). CardDemoScene
   * calls it again when its maze's art is missing, so a failed download is tried again.
   */
  loadDemos(): void {
    for (const maze of allDemoMazes()) {
      for (const image of demoImages(maze.id)) {
        if (this.textures.exists(image.key) || this.filesQueued.has(image.key)) continue;
        this.filesQueued.add(image.key);
        this.load.image(image.key, image.file);
      }
    }
    this.load.start();
  }

  /** A demo maze's four layers are here (else the demo draws its placeholder blocks). */
  demoArtLoaded(demoId: string): boolean {
    return demoImages(demoId).every((image) => this.textures.exists(image.key));
  }

  /**
   * Queues whatever the ladder still lacks (all of it, the first time). LadderScene calls it again
   * when something is missing, so a failed download is tried again.
   */
  loadLadder(): void {
    if (!this.cache.json.exists(LADDER_SPEC.key) && !this.filesQueued.has(LADDER_SPEC.key)) {
      this.filesQueued.add(LADDER_SPEC.key);
      this.load.json(LADDER_SPEC.key, LADDER_SPEC.file);
    }
    for (const image of Object.values(LADDER_IMAGES)) {
      if (this.textures.exists(image.key) || this.filesQueued.has(image.key)) continue;
      this.filesQueued.add(image.key);
      this.load.image(image.key, image.file);
    }
    for (const atlas of Object.values(LADDER_ATLASES)) {
      if (this.textures.exists(atlas.key) || this.filesQueued.has(atlas.key)) continue;
      this.filesQueued.add(atlas.key);
      this.load.atlas(atlas.key, atlas.image, atlas.frames);
    }
    if (this.audioList) this.queueSounds(ladderSounds(this.audioList));
    this.load.start();
  }

  /** The ladder's art and numbers are here (its sounds may still be on their way: they are optional). */
  ladderLoaded(): boolean {
    const textures = [...Object.values(LADDER_IMAGES), ...Object.values(LADDER_ATLASES)];
    return this.cache.json.exists(LADDER_SPEC.key) && textures.every((texture) => this.textures.exists(texture.key));
  }

  override update(): void {
    this.music.update();
    this.ambience.update();
  }

  /**
   * Starts downloading a maze's art (for `layout`: the Forge has two, manifest mazeArtId()) and
   * sounds: only what isn't loaded or on its way already, so a maze that failed before is tried again.
   */
  prefetchMaze(mazeId: string, layout: LayoutKind = 'base'): void {
    const isLoaded = (key: string): boolean => this.textures.exists(key);
    const artId = mazeArtId(mazeId, layout);
    for (const image of this.mazeArt.layersToLoad(artId, mazeImages(artId), isLoaded)) {
      // One request with a time-out, and none of Phaser's own retries: the ledger counts tries.
      this.load.image(image.key, image.file, MAZE_LAYER_XHR);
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
   * and every other cave's music and ambience is released. `next.layout` is a guess when the next
   * maze is the Forge (its layout waits for this maze's verdict); the ladder asks for the real one.
   */
  enterMaze(mazeId: string, layout: LayoutKind, next: { readonly mazeId: string; readonly layout: LayoutKind } | null): void {
    this.prefetchMaze(mazeId, layout);
    if (next !== null) {
      if (this.load.isLoading()) this.load.once(Phaser.Loader.Events.COMPLETE, () => this.prefetchMaze(next.mazeId, next.layout));
      else this.prefetchMaze(next.mazeId, next.layout);
    }
    this.releaseCaveAudio([mazeId, next?.mazeId ?? null]);
  }

  /** Never prefetched counts as loading: call prefetchMaze() or enterMaze() first. */
  mazeArtState(mazeId: string, layout: LayoutKind = 'base'): MazeArtState {
    return this.mazeArt.state(mazeArtId(mazeId, layout));
  }

  /**
   * Can a maze start (in this layout)? Yes once its art is ready, or has failed twice in a row (then
   * it is drawn with placeholder blocks). After one failed try it asks for the art again, so call
   * this every frame while waiting (MazeScene, LadderScene).
   */
  mazeArtSettled(mazeId: string, layout: LayoutKind = 'base'): boolean {
    const art = this.mazeArt.state(mazeArtId(mazeId, layout));
    if (art === 'retry') this.prefetchMaze(mazeId, layout);
    return art === 'ready' || art === 'failed';
  }

  /** The files that failed in a maze's latest try, for the dev warning (empty unless failed). */
  failedMazeFiles(mazeId: string, layout: LayoutKind = 'base'): readonly string[] {
    return this.mazeArt.failedFiles(mazeArtId(mazeId, layout));
  }

  /** A cave's footstep surfaces (audio.json "footsteps"), or null when the game has no audio. */
  footstepSurfaces(audioKey: string): { readonly land: string; readonly water: string } | null {
    const list = this.audioList;
    return list ? { land: landSurface(list, audioKey), water: list.footsteps.onWaterTiles } : null;
  }

  private queueSounds(sounds: readonly SoundFile[]): void {
    for (const sound of sounds) {
      // The loader skips a key that is cached or queued without firing any event, so skip those here.
      if (this.cache.audio.exists(sound.key) || this.filesQueued.has(sound.key)) continue;
      this.filesQueued.add(sound.key);
      // Two URLs (ogg, mp3): Phaser picks the first one this browser can play.
      this.load.audio(sound.key, [...sound.files]);
    }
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
