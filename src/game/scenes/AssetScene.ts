import Phaser from 'phaser';
import type { LayoutKind } from '../../core/maze';
import {
  AUDIO_LIST_KEY,
  INTRO_CUES,
  INTRO_MUSIC_KEY,
  INTRO_POSTER,
  LADDER_ATLASES,
  LADDER_IMAGES,
  LADDER_SPEC,
  TITLE_EYES,
  TITLE_IMAGES,
  TITLE_MUSIC_KEY,
  TITLE_SPEC,
  ambienceKey,
  caveAmbience,
  caveEffects,
  caveMusic,
  commonSounds,
  demoImages,
  introMusic,
  ladderSounds,
  landSurface,
  logoSting,
  mazeArtId,
  mazeImages,
  musicKey,
  readAudioList,
  titleMusic,
  type AudioList,
  type SoundFile,
} from '../assets/manifest';
import { MAZE_LAYER_XHR, MazeArtLedger, type MazeArtState } from '../assets/mazeArtLedger';
import { applyAudio } from '../audio/applyAudio';
import { mixFor } from '../audio/mix';
import { LoopChannel } from '../audio/music';
import { allDemoMazes, demoMazeById, mazeAssetInfoFor } from '../content';
import type { FileState } from '../introTimeline';
import { startMazePrep, type MazePrep, type PreparedMaze } from '../render/mazePrep';
import { startShaderWarmUp, type ShaderWarmUp } from '../render/shaderWarmUp';
import { SceneKey } from '../sceneKeys';
import { saves } from '../storage/saveStore';

/**
 * A frame's time for setting the cards' demos up in the background: less than a maze's (this runs
 * under whatever screen is showing), and a demo is small (15 × 7 tiles), so all four are done in
 * well under a second.
 */
const DEMO_PREP_BUDGET_MS = 1;

/**
 * An invisible scene that owns loading and music (architecture rule 4: one scene per screen,
 * plus this one). BootScene launches it after "Press any key", and it never stops.
 *
 * Why a scene: a scene's loader, tweens and update() only run while the scene runs. Screens come
 * and go, so a download, or a music fade, started by one screen would die with it. This scene
 * outlives them all.
 *
 * What it loads, in the background:
 * - straight away, for the next screens: the logo's sting (the Logo screen waits a moment for it),
 *   the title screen's files (title.json, the poster, the wordmark, the eyes; about 220 KB) and the
 *   effects every maze and menu uses;
 * - once those are in (so they don't share the bandwidth): the title theme (1.8 MB), the ladder
 *   between mazes (its art, ladder.json and sounds, about 90 KB of images) and the cards' demo mazes;
 * - loadIntro(): the intro's poster, cues and soundtrack (2.8 MB), when New Game starts the intro;
 *   the soundtrack is let go again as soon as the intro is over (about 65 MB decoded);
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
  /** The last enterMaze() call's maze and next maze, so the same call twice in a row runs once. */
  private lastEntered: string | null = null;
  /**
   * The cards' demo mazes' lighting, set up once each and kept for the whole game (four small
   * textures), so a demo's loops and Replay don't set it up again (render/mazePrep.ts).
   */
  private readonly demoPreps = new Map<string, MazePrep>();
  /**
   * The shader warm-up, finished here when "Press any key" came before BootScene's was done (nothing
   * to do otherwise; render/shaderWarmUp.ts).
   */
  private warmUp!: ShaderWarmUp;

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
    this.warmUp = startShaderWarmUp(this);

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

    // The second batch waits for the first: registered before start(), because a batch with
    // nothing to load completes at once.
    this.load.once(Phaser.Loader.Events.COMPLETE, () => {
      if (this.audioList) this.queueSounds([titleMusic(this.audioList)]);
      this.loadLadder();
      // The cards' demo mazes (about 190 KB): not needed until after maze 5.
      this.loadDemos();
    });
    // First what the next screens need: the logo's sting, the title screen, the menus' sounds.
    if (this.audioList) this.queueSounds([logoSting(this.audioList)]);
    this.loadTitle();
    if (this.audioList) this.queueSounds(commonSounds(this.audioList));
    this.load.start();
  }

  /**
   * Queues whatever the title screen still lacks (all of it, the first time). TitleScene calls it
   * again as it opens, so a failed download is tried again. (Its video isn't here: a Video object
   * streams it.)
   */
  loadTitle(): void {
    if (!this.cache.json.exists(TITLE_SPEC.key) && !this.filesQueued.has(TITLE_SPEC.key)) {
      this.filesQueued.add(TITLE_SPEC.key);
      this.load.json(TITLE_SPEC.key, TITLE_SPEC.file);
    }
    for (const image of Object.values(TITLE_IMAGES)) {
      if (this.textures.exists(image.key) || this.filesQueued.has(image.key)) continue;
      this.filesQueued.add(image.key);
      this.load.image(image.key, image.file);
    }
    if (!this.textures.exists(TITLE_EYES.key) && !this.filesQueued.has(TITLE_EYES.key)) {
      this.filesQueued.add(TITLE_EYES.key);
      this.load.atlas(TITLE_EYES.key, TITLE_EYES.image, TITLE_EYES.frames);
    }
    this.load.start();
  }

  /** The title theme, with the music rule's fades; downloaded again if it was released (or failed). */
  playTitleTheme(): void {
    if (this.audioList) this.queueSounds([titleMusic(this.audioList)]);
    this.load.start();
    this.music.play(TITLE_MUSIC_KEY);
  }

  /**
   * Queues whatever the intro still lacks: the poster, the cues and the soundtrack (2.8 MB). IntroScene
   * calls it as New Game starts it, so each New Game tries a failed file again. (The video isn't here:
   * a Video object streams it.)
   */
  loadIntro(): void {
    if (!this.textures.exists(INTRO_POSTER.key) && !this.filesQueued.has(INTRO_POSTER.key)) {
      this.filesQueued.add(INTRO_POSTER.key);
      this.load.image(INTRO_POSTER.key, INTRO_POSTER.file);
    }
    if (!this.cache.json.exists(INTRO_CUES.key) && !this.filesQueued.has(INTRO_CUES.key)) {
      this.filesQueued.add(INTRO_CUES.key);
      this.load.json(INTRO_CUES.key, INTRO_CUES.file);
    }
    if (this.audioList) this.queueSounds([introMusic(this.audioList)]);
    this.load.start();
  }

  /** Each intro file after loadIntro(): here, on its way, or failed (also with no audio at all). */
  introFileState(file: 'poster' | 'cues' | 'soundtrack'): FileState {
    const loaded =
      file === 'poster' ? this.textures.exists(INTRO_POSTER.key)
      : file === 'cues' ? this.cache.json.exists(INTRO_CUES.key)
      : this.cache.audio.exists(INTRO_MUSIC_KEY);
    if (loaded) return 'ready';
    const key = file === 'poster' ? INTRO_POSTER.key : file === 'cues' ? INTRO_CUES.key : INTRO_MUSIC_KEY;
    // A file leaves filesQueued only once it is in its cache, or has failed (AssetScene.create()).
    return this.filesQueued.has(key) ? 'loading' : 'failed';
  }

  /**
   * Lets the decoded soundtrack go (about 65 MB) once the intro is over. A sound still fading out
   * keeps its own copy, so this is safe at once.
   */
  releaseIntro(): void {
    if (this.cache.audio.exists(INTRO_MUSIC_KEY)) this.cache.audio.remove(INTRO_MUSIC_KEY);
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
   * A demo maze's lighting, set up (null while its art isn't here: the demo draws placeholder
   * blocks). Usually done long before a card opens (update() works on it in the background);
   * if not, the rest is done now.
   */
  demoPrep(demoId: string): PreparedMaze | null {
    const prep = this.demoPrepFor(demoId);
    return prep ? prep.finish() : null;
  }

  /** The demo's setup, started once its art is here. */
  private demoPrepFor(demoId: string): MazePrep | null {
    const existing = this.demoPreps.get(demoId);
    if (existing) return existing;
    if (!this.demoArtLoaded(demoId)) return null;
    const prep = startMazePrep(this, { artId: demoId, grid: demoMazeById(demoId).grid });
    this.demoPreps.set(demoId, prep);
    return prep;
  }

  /** Sets the demos up in the background, one small job a frame, once their art is here. */
  private prepareDemos(): void {
    for (const maze of allDemoMazes()) {
      const prep = this.demoPrepFor(maze.id);
      if (prep && !prep.done) {
        prep.step(DEMO_PREP_BUDGET_MS);
        return;
      }
    }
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
    this.prepareDemos();
    this.warmUp.update();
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
    // Asked twice in a row for the same (the ladder as its setup finishes, then the maze itself):
    // the second time does nothing, so the maze's first frame doesn't open downloads.
    const entering = `${mazeArtId(mazeId, layout)} then ${next ? mazeArtId(next.mazeId, next.layout) : 'none'}`;
    if (entering === this.lastEntered) return;
    this.lastEntered = entering;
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

  /**
   * Removes decoded music and ambience of every cave except these mazes' (and what still plays),
   * the title theme (about 35 MB decoded; the title asks for it again) and the intro's soundtrack
   * (if it finished loading only after the intro was skipped).
   */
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
    const tracks = [
      ...Object.keys(list.music).flatMap((audioKey) => [musicKey(audioKey), ambienceKey(audioKey)]),
      TITLE_MUSIC_KEY,
      INTRO_MUSIC_KEY,
    ];
    for (const key of tracks) {
      // A sound that is playing keeps its own copy of the data, so this only frees the cache's.
      if (!keep.has(key) && this.cache.audio.exists(key)) this.cache.audio.remove(key);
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
