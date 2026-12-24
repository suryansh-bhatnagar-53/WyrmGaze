/**
 * Every file the game loads from public/, in one place.
 *
 * Plain TypeScript with no Phaser, so three users share the same list:
 * - the game (BootScene and AssetScene load from it),
 * - the build (vite.config.ts copies exactly these files into dist/, and nothing else),
 * - the tests (every file must exist, every maze layer must be 464×240, ...).
 * So a file the game doesn't load never ships, and a file it does load can't be forgotten.
 *
 * Paths are relative to public/, which is also where they end up next to index.html in dist/.
 *
 * This file imports only types, so vite.config.ts can load it without bundling the rest of the
 * game (Vite's future "native" config loader runs the config file as plain Node code).
 */
import type { EnemyType } from '../../core/enemy';
import type { Environment, LayoutKind, MazeDef } from '../../core/maze';

/** A texture atlas: a PNG plus its frame list in Phaser's "JSON hash" format. */
export interface AtlasFile {
  readonly key: string;
  readonly image: string;
  readonly frames: string;
}

/**
 * The atlases. All tiny (about 14 KB over the wire together: the UI kit about 1.5 KB of it, the eyes'
 * glow and the particles about 2 KB), so BootScene loads them before "Press any key", and every scene
 * can count on them.
 */
export const ATLASES = {
  actors: { key: 'actors', image: 'assets/sprites/actors.png', frames: 'assets/sprites/actors.json' },
  /** The glowing pixels of each actor (eyes, flames), same frames as `actors`, drawn on top with ADD. */
  actorsGlow: { key: 'actors-glow', image: 'assets/sprites/actors_emissive.png', frames: 'assets/sprites/actors.json' },
  /** look-2 … look+2, and for The Gaze wide-2 … wide+2, half and shut (pack v1.6). */
  wyrmEyes: { key: 'wyrm-eyes', image: 'assets/hud/wyrm_eyes.png', frames: 'assets/hud/wyrm_eyes.json' },
  hearts: { key: 'hearts', image: 'assets/hud/hearts.png', frames: 'assets/hud/hearts.json' },
  lava: { key: 'lava', image: 'assets/tiles/lava.png', frames: 'assets/tiles/lava.json' },
  // Milestone 4, pack v1.6 (ASSETS.md, "Final trials").
  /** Sealed Gate: the rune stones, the exit's seal and its breaking (TRIAL_FRAMES). */
  trial: { key: 'trial', image: 'assets/sprites/trial.png', frames: 'assets/sprites/trial.json' },
  trialGlow: { key: 'trial-glow', image: 'assets/sprites/trial_emissive.png', frames: 'assets/sprites/trial.json' },
  /** Sealed Gate's rune counter in the HUD, beside the hearts: `full`, `empty`. */
  runes: { key: 'runes', image: 'assets/hud/runes.png', frames: 'assets/hud/runes.json' },
  /** The Wyrm's coin: `eye`, `flame` (the faces) and `edge0` … `edge2` (coinTossTimeline.ts's CoinFrame). */
  coin: { key: 'coin', image: 'assets/sprites/coin.png', frames: 'assets/sprites/coin.json' },
  coinGlow: { key: 'coin-glow', image: 'assets/sprites/coin_emissive.png', frames: 'assets/sprites/coin.json' },
  // Pack v1.7: The Gaze's reverence.
  /** A drake hatchling bowing to the open eyes: `bow0` (the head going down), `bow1` (bowed); facing right. */
  hatchling: { key: 'hatchling', image: 'assets/sprites/hatchling.png', frames: 'assets/sprites/hatchling.json' },
  /** Only `bow0` has glowing pixels (the eyes are dim in `bow0`, shut in `bow1`). */
  hatchlingGlow: { key: 'hatchling-glow', image: 'assets/sprites/hatchling_emissive.png', frames: 'assets/sprites/hatchling.json' },
  // Pack v1.8, used since Milestone 5 phase 4 (ASSETS.md, "UI kit"): the Options page's parts.
  /** `panel` and `key_cap` (nine-slices), slider track/fill/knob, toggles, arrows, the flame cursor. */
  uiKit: { key: 'ui-kit', image: 'assets/ui/kit.png', frames: 'assets/ui/kit.json' },
  /** Only `cursor0` / `cursor1` glow. */
  uiKitGlow: { key: 'ui-kit-glow', image: 'assets/ui/kit_emissive.png', frames: 'assets/ui/kit.json' },
  // Milestone 5 phase 6 (lighting and particles).
  /** The eyes' glowing pixels, same frames as `wyrmEyes`, added on top (render/wyrmEyes.ts). */
  wyrmEyesGlow: { key: 'wyrm-eyes-glow', image: 'assets/hud/wyrm_eyes_emissive.png', frames: 'assets/hud/wyrm_eyes.json' },
  /** Pack v1.8's particles, 8 × 8 each (particles.ts PARTICLE_KINDS): dust and smoke are drawn from this. */
  particles: { key: 'particles', image: 'assets/sprites/particles.png', frames: 'assets/sprites/particles.json' },
  /** Every particle but dust and smoke glows: drawn from this layer, added. */
  particlesGlow: { key: 'particles-glow', image: 'assets/sprites/particles_emissive.png', frames: 'assets/sprites/particles.json' },
} as const satisfies Record<string, AtlasFile>;

/** The frame lists the atlases use, each once: a glow layer shares its base sheet's (actors.json, …). */
export function atlasFrameLists(): string[] {
  return [...new Set(Object.values(ATLASES).map((atlas) => atlas.frames))];
}

/** One frame of an atlas: its name and where it sits in the sheet, in pixels. */
export interface AtlasFrame {
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/**
 * Reads a frame list (`{ frames: { name: { frame: { x, y, w, h } } } }`, the pack's JSON hash), or
 * returns null if it isn't one. BootScene adds these frames to each atlas image itself (phase 7), so
 * a shared list is fetched once; the pack's frames are never trimmed or rotated (a test checks).
 */
export function readAtlasFrames(json: unknown): AtlasFrame[] | null {
  if (typeof json !== 'object' || json === null || !('frames' in json)) return null;
  const { frames } = json;
  if (typeof frames !== 'object' || frames === null || Array.isArray(frames)) return null;
  const read: AtlasFrame[] = [];
  for (const [name, entry] of Object.entries(frames as Record<string, unknown>)) {
    const frame: unknown = typeof entry === 'object' && entry !== null && 'frame' in entry ? entry.frame : null;
    if (typeof frame !== 'object' || frame === null) return null;
    const { x, y, w, h } = frame as Record<string, unknown>;
    if (typeof x !== 'number' || typeof y !== 'number' || typeof w !== 'number' || typeof h !== 'number') return null;
    read.push({ name, x, y, w, h });
  }
  return read;
}

/**
 * sprites/trial's frames: one rune stone per rune, in order (three different glyphs), the seal over
 * the exit, and its breaking, played once at UNSEAL_FPS when the last rune is taken.
 */
export const TRIAL_FRAMES = {
  runes: ['rune0', 'rune1', 'rune2'],
  seal: 'exit_seal',
  unseal: ['exit_unseal0', 'exit_unseal1', 'exit_unseal2', 'exit_unseal3'],
} as const;
export const UNSEAL_FPS = 10;

/** The audio list (music, ambience, effects and footstep surfaces). Loaded by BootScene, about 3 KB. */
export const AUDIO_LIST_FILE = 'assets/audio/audio.json';
export const AUDIO_LIST_KEY = 'audio-list';

/**
 * A bitmap font: its glyph sheet (white glyphs, tinted for colour) and its BMFont XML, the format
 * Phaser's BitmapText loader reads. (The pack's `.fnt` files hold the same data in BMFont's text
 * format, which Phaser can't read, so they don't ship.)
 */
export interface FontFile {
  readonly key: string;
  readonly image: string;
  readonly data: string;
}

/**
 * The game's four fonts (pack v1.8, ASSETS.md "Fonts"). Boot loads them before "Press any key",
 * whose prompt is already text. About 14 KB over the wire (the PNGs 9 KB, the XML gzipped).
 */
export const FONTS = {
  /** Wyrm 6 (line 9, base 6): all game text. */
  ui: { key: 'font-ui', image: 'assets/fonts/ui.png', data: 'assets/fonts/ui.xml' },
  /** Wyrm 6 with a 1 px dark outline (line 11), the same advances: text drawn over the maze. */
  outline: { key: 'font-ui-outline', image: 'assets/fonts/ui_outline.png', data: 'assets/fonts/ui_outline.xml' },
  /** Cinzel Bold 16 px with a 1 px dark outline (line 24): screen titles. */
  heading: { key: 'font-heading', image: 'assets/fonts/heading.png', data: 'assets/fonts/heading.xml' },
  /** Cinzel Bold 12 px with a 1 px dark outline (line 19): the title menu. */
  menu: { key: 'font-menu', image: 'assets/fonts/menu.png', data: 'assets/fonts/menu.xml' },
} as const satisfies Record<string, FontFile>;

/**
 * Cinzel's licence (SIL Open Font License 1.1). A bitmap font made from Cinzel is a "Modified
 * Version" under the OFL, so the licence must travel with it: it ships next to the fonts, though the
 * game never loads it. (Wyrm 6 is original art, © Suryansh Bhatnagar, so it needs none.)
 */
export const FONT_LICENCE_FILE = 'assets/fonts/OFL-Cinzel.txt';

/**
 * The SURYABIT GAMES logo's torch flicker (pack v1.8's logo, ASSETS.md): four whole-screen frames
 * (480×270), their durations in the JSON's meta.frameDurationsMs. The Logo screen follows "Press any
 * key" at once, so it is in the first load (Milestone 5, D16; about 9 KB). The still logo
 * (suryabit_logo.png) is the same picture, so it isn't loaded or shipped.
 */
export const LOGO_ATLAS = {
  key: 'logo-flicker',
  image: 'assets/logo/suryabit_logo_flicker.png',
  frames: 'assets/logo/suryabit_logo_flicker.json',
} as const satisfies AtlasFile;

/**
 * What BootScene loads before "Press any key": the atlases, the fonts, the logo and the audio list,
 * each file once (the first-load budget is 600 KB with the code). Everything else loads in the
 * background afterwards.
 */
export function bootFiles(): string[] {
  return [
    ...new Set([
      ...Object.values(ATLASES).flatMap((atlas) => [atlas.image, atlas.frames]),
      ...Object.values(FONTS).flatMap((font) => [font.image, font.data]),
      LOGO_ATLAS.image,
      LOGO_ATLAS.frames,
      AUDIO_LIST_FILE,
    ]),
  ];
}

// ---------------------------------------------------------------------------
// The title screen (pack v1.5, ASSETS.md "Title screen"). Not part of the first load: AssetScene
// loads it first thing after "Press any key", while the logo and the disclaimer show.

/** title.json: where the eyes go, how they look and blink, where the menu goes (titleScreen.ts). */
export const TITLE_SPEC = { key: 'title-spec', file: 'assets/title/title.json' } as const;

/**
 * The poster is the video's first frame (the background with the wordmark in it), shown at once;
 * the wordmark alone (on transparent) stands in on a dark screen until the poster has loaded.
 */
export const TITLE_IMAGES = {
  poster: { key: 'title-poster', file: 'assets/title/title_bg_poster.png' },
  wordmark: { key: 'title-wordmark', file: 'assets/title/title_wordmark.png' },
} as const satisfies Record<string, ImageFile>;

/** The Wyrm's eyes: `<side>_look_<ix>_<iy>` (21 per eye) and the blink overlays `<side>_lid1/lid2/shut`. */
export const TITLE_EYES = { key: 'title-eyes', image: 'assets/title/title_eyes.png', frames: 'assets/title/title_eyes.json' } as const satisfies AtlasFile;

/** The background loop (12 s, 960×540, muted). Never loaded by the loader: a Video object streams it. */
export const TITLE_VIDEO_FILE = 'assets/title/title_bg_loop.mp4';

/** Every title screen file, for the build. */
function titleFiles(): string[] {
  return [
    TITLE_SPEC.file,
    ...Object.values(TITLE_IMAGES).map((image) => image.file),
    TITLE_EYES.image,
    TITLE_EYES.frames,
    TITLE_VIDEO_FILE,
  ];
}

// ---------------------------------------------------------------------------
// The intro (pack v1.9.1, ASSETS.md "The intro"; Milestone 5 D1). Not part of the first load, nor
// of the title's: AssetScene loads it when New Game is chosen (IntroScene asks).

/** The city 1.5 s in (960×540, drawn at half size), shown behind "Loading…". */
export const INTRO_POSTER = { key: 'intro-poster', file: 'assets/intro/intro_poster.png' } as const satisfies ImageFile;

/** The shakes and flashes the video leaves to the game (introTimeline.ts reads them). */
export const INTRO_CUES = { key: 'intro-cues', file: 'assets/intro/intro_cues.json' } as const;

/**
 * 3:05, 960×540, 30 fps, muted, about 9 MB (exact size in ASSETS.md). Never loaded by the loader: a
 * Video object streams it.
 */
export const INTRO_VIDEO_FILE = 'assets/intro/intro.mp4';

/** The intro's soundtrack's key in the music channel. */
export const INTRO_MUSIC_KEY = 'intro-soundtrack';

/** The whole soundtrack (music, voices, effects; 184.9 s, no loop; 2.8 MB as ogg, about 65 MB decoded). */
export function introMusic(list: AudioList): SoundFile {
  return { key: INTRO_MUSIC_KEY, files: audioFiles(list.intro) };
}

/** Every intro file but the soundtrack, for the build. */
function introFiles(): string[] {
  return [INTRO_POSTER.file, INTRO_CUES.file, INTRO_VIDEO_FILE];
}

// ---------------------------------------------------------------------------
// The ladder between mazes (ASSETS.md, "Ladder transition"). Not part of the first load:
// AssetScene loads it in the background after "Press any key".

/** ladder.json: every number of the scene (layout, speeds, caption), read by ladderTimeline.ts. */
export const LADDER_SPEC = { key: 'ladder-spec', file: 'assets/ladder/ladder.json' } as const;

/** The shaft, pre-lit: a strip that tiles up and down, and the piece with the floor. */
export const LADDER_IMAGES = {
  strip: { key: 'ladder-strip', file: 'assets/ladder/shaft_strip.png' },
  bottom: { key: 'ladder-bottom', file: 'assets/ladder/shaft_bottom.png' },
} as const satisfies Record<string, ImageFile>;

/** The climbing hero (climb0–3, stand), his glowing pixels (the torch on his back), the wall-torch flames. */
export const LADDER_ATLASES = {
  hero: { key: 'ladder-hero', image: 'assets/ladder/hero_climb.png', frames: 'assets/ladder/hero_climb.json' },
  heroGlow: { key: 'ladder-hero-glow', image: 'assets/ladder/hero_climb_emissive.png', frames: 'assets/ladder/hero_climb.json' },
  flame: { key: 'ladder-flame', image: 'assets/ladder/torch_flame.png', frames: 'assets/ladder/torch_flame.json' },
} as const satisfies Record<string, AtlasFile>;

/** The ladder's sounds (the same names as ladder.json's "sounds"; a test checks). */
export const LADDER_SFX = {
  steps: ['ladder_step_1', 'ladder_step_2', 'ladder_step_3'],
  loop: 'torch_crackle_loop',
  land: 'ladder_land',
} as const;

/** Every ladder image and frame file, for the build. */
function ladderFiles(): string[] {
  return [
    LADDER_SPEC.file,
    ...Object.values(LADDER_IMAGES).map((image) => image.file),
    ...Object.values(LADDER_ATLASES).flatMap((atlas) => [atlas.image, atlas.frames]),
  ];
}

// ---------------------------------------------------------------------------
// Maze art: four layers per maze, made by tools/art/render_mazes.py.

/**
 * albedo: the colours; light: the baked lights (decoded ×2); emissive: pixels that glow by
 * themselves; receive: how much torch and lava light each pixel takes (wall tops 0.42).
 * The fifth file, <id>.preview.png, is for people only and never ships.
 */
export const MAZE_LAYERS = ['albedo', 'light', 'emissive', 'receive'] as const;
export type MazeLayer = (typeof MAZE_LAYERS)[number];

/** Every layer covers the whole 29 × 15 maze: 464 × 240 pixels. */
export const MAZE_ART_WIDTH = 464;
export const MAZE_ART_HEIGHT = 240;

export interface ImageFile {
  readonly key: string;
  readonly file: string;
}

export function mazeLayerKey(mazeId: string, layer: MazeLayer): string {
  return `maze-${mazeId}-${layer}`;
}

/** `artId`: a maze id, or mazeArtId()'s "<id>-open" for a maze's open layout. */
export function mazeImages(artId: string): ImageFile[] {
  return MAZE_LAYERS.map((layer) => ({ key: mazeLayerKey(artId, layer), file: `assets/mazes/${artId}.${layer}.png` }));
}

/**
 * Whose art a layout is drawn with: the maze's own, or "<id>-open" for the layout with the
 * extra-hunter openings (tools/art/render_open_layouts.py renders it: the same pits, props and
 * torches, with the cooled pits as plain floor). Its files load, retry and ship like any maze's.
 */
export function mazeArtId(mazeId: string, layout: LayoutKind): string {
  return layout === 'open' ? `${mazeId}-open` : mazeId;
}

/**
 * The cards' demo mazes (src/data/demos/, Milestone 4) have the same four layers, rendered by the
 * same script into assets/demos/, at 15 × 7 tiles. Their ids all start "demo-", so their texture
 * keys never meet a real maze's.
 */
export const DEMO_ART_WIDTH = 240;
export const DEMO_ART_HEIGHT = 112;

export function demoImages(demoId: string): ImageFile[] {
  return MAZE_LAYERS.map((layer) => ({ key: mazeLayerKey(demoId, layer), file: `assets/demos/${demoId}.${layer}.png` }));
}

// ---------------------------------------------------------------------------
// Audio.

/** The part of audio.json the game reads. Paths have no extension (see audioFiles()). */
export interface AudioList {
  readonly music: Readonly<Record<string, string>>;
  readonly ambience: Readonly<Record<string, string>>;
  readonly sfx: Readonly<Record<string, string>>;
  readonly footsteps: { readonly byCave: Readonly<Record<string, string>>; readonly onWaterTiles: string };
  /** The title theme, "Rise of the Slayer" (pack v1.3). */
  readonly title: string;
  /** The intro's soundtrack (pack v1.9). */
  readonly intro: string;
}

/** Checks the shape of audio.json, so a broken pack fails with a clear message instead of silence. */
export function readAudioList(json: unknown): AudioList {
  if (!isRecord(json)) throw new Error('audio.json: expected an object');
  const footsteps = json.footsteps;
  if (!isRecord(footsteps)) throw new Error('audio.json: "footsteps" must be an object');
  if (typeof footsteps.onWaterTiles !== 'string') throw new Error('audio.json: "footsteps.onWaterTiles" must be a string');
  const music = stringTable(json.music, 'music');
  const ambience = stringTable(json.ambience, 'ambience');
  const sfx = stringTable(json.sfx, 'sfx');
  const byCave = stringTable(footsteps.byCave, 'footsteps.byCave');
  if (typeof json.title !== 'string') throw new Error('audio.json: "title" must be a string');
  if (typeof json.intro !== 'string') throw new Error('audio.json: "intro" must be a string');
  return { music, ambience, sfx, footsteps: { byCave, onWaterTiles: footsteps.onWaterTiles }, title: json.title, intro: json.intro };
}

/** Both formats ship; Phaser picks the first one the browser can play (Safari can't play ogg). */
export const AUDIO_FORMATS = ['ogg', 'mp3'] as const;

export function audioFiles(path: string): string[] {
  return AUDIO_FORMATS.map((format) => `assets/audio/${path}.${format}`);
}

export interface SoundFile {
  /** The key in Phaser's audio cache. */
  readonly key: string;
  readonly files: readonly string[];
}

/** Effects the game plays by name. Cave-specific ones come from alertSfx() and stepSfx(). */
export const SFX = {
  uiMove: 'ui_move',
  uiSelect: 'ui_select',
  uiBack: 'ui_back',
  /** Pack v1.8: one per slider step in Options. */
  uiSliderTick: 'ui_slider_tick',
  wallBump: 'wall_bump',
  timerTick: 'timer_warning_tick',
  timeUp: 'time_up_wyrm_roar',
  ventsOpen: 'lava_vents_open',
  lavaFlow: 'lava_flow_loop',
  enemyBurn: 'enemy_burn',
  heartLost: 'heart_lost',
  respawn: 'respawn_at_entry',
  deathLava: 'death_lava',
  mazeClear: 'maze_clear',
  gameOver: 'game_over',
  chapterComplete: 'chapter_complete_fanfare',
  verdictMore: 'verdict_more_hunters',
  verdictFewer: 'verdict_fewer_hunters',
  verdictSame: 'verdict_no_change',
  // Milestone 4, the Wyrm's judgement and the coin toss (pack v1.3).
  wyrmLaugh: 'wyrm_laugh',
  wyrmMeh: 'wyrm_meh',
  heartbeat: 'heartbeat_loop',
  coinFlip: 'coin_flip',
  coinSpin: 'coin_spin_loop',
  coinLand: 'coin_land',
  // Milestone 4, the final trial (pack v1.6).
  beamReveal: 'beam_reveal',
  runePickup: 'rune_pickup',
  gateUnseal: 'gate_unseal',
  gazeWarning: 'gaze_warning',
  gazeSpotted: 'gaze_spotted',
  lightsOut: 'lights_out',
  // The Gaze's reverence (pack v1.7): once per opening, as the hatchlings bow.
  hatchlingsBow: 'hatchlings_bow',
} as const;

/** Lights Out: a hunter's footstep in the dark, one of three at random (dry and centred: the game sets volume and pan). */
export const DRAKE_STEP_SFX = ['drake_step_1', 'drake_step_2', 'drake_step_3'] as const;

/** One of these plays for each ring the lava spreads (not for each tile). */
export const LAVA_SPREAD_SFX = ['lava_spread_1', 'lava_spread_2', 'lava_spread_3'] as const;

/** Each footstep surface has three recordings; one is picked at random per step. */
export const STEP_VARIANTS = 3;

/** A hunter's shout: alert_<spriteKey>. */
export function alertSfx(spriteKey: string): string {
  return `alert_${spriteKey}`;
}

/** step_<surface>_<1..3> */
export function stepSfx(surface: string, variant: number): string {
  return `step_${surface}_${variant}`;
}

export function musicKey(audioKey: string): string {
  return `music:${audioKey}`;
}

export function ambienceKey(audioKey: string): string {
  return `ambience:${audioKey}`;
}

/** Effects every maze and menu may play: loaded once, in the background, after "Press any key". */
export function commonSounds(list: AudioList): SoundFile[] {
  return [...Object.values(SFX), ...LAVA_SPREAD_SFX, ...DRAKE_STEP_SFX].map((name) => effect(list, name));
}

/** The ladder's steps, torch crackle and landing: loaded with the ladder's art, after "Press any key". */
export function ladderSounds(list: AudioList): SoundFile[] {
  return [...LADDER_SFX.steps, LADDER_SFX.loop, LADDER_SFX.land].map((name) => effect(list, name));
}

/** The match, the torch catching and a low swell (1.6 s), with the logo's flicker (ASSETS.md, "The logo sting"). */
export const LOGO_STING_SFX = 'logo_sting';

/** Loaded first after "Press any key": the Logo screen waits a moment for it. */
export function logoSting(list: AudioList): SoundFile {
  return effect(list, LOGO_STING_SFX);
}

/** The title theme's key in the music channel (it isn't a cave's, so not musicKey()). */
export const TITLE_MUSIC_KEY = 'title-theme';

/** The title theme (1:43, loops; 1.8 MB as ogg): loaded after the title screen's own files. */
export function titleMusic(list: AudioList): SoundFile {
  return { key: TITLE_MUSIC_KEY, files: audioFiles(list.title) };
}

// ---------------------------------------------------------------------------
// One maze's assets.

/** What the asset lists need to know about one maze. */
export interface MazeAssetInfo {
  readonly mazeId: string;
  /** Its cave's audioKey (environments.json): music, ambience and footstep surface. */
  readonly audioKey: string;
  /** Its hunters' spriteKey (enemies.json): atlas frame and alert sound. */
  readonly spriteKey: string;
  /** Water tiles play the water footsteps. */
  readonly hasWater: boolean;
  /** It has extra-hunter openings, so its open layout's art ships too (only the Obsidian Forge). */
  readonly hasOpenLayout: boolean;
}

/** Built from the maze file itself, so the game and the build compute it the same way. */
export function mazeAssetInfo(
  def: MazeDef,
  environments: readonly Environment[],
  enemyTypes: readonly Pick<EnemyType, 'id' | 'spriteKey'>[],
): MazeAssetInfo {
  const environment = environments.find((candidate) => candidate.id === def.environmentId);
  if (!environment) throw new Error(`Maze '${def.id}': no environment '${def.environmentId}'`);
  const enemyType = enemyTypes.find((candidate) => candidate.id === environment.enemyTypeId);
  if (!enemyType) throw new Error(`Environment '${environment.id}': no enemy type '${environment.enemyTypeId}'`);
  return {
    mazeId: def.id,
    audioKey: environment.audioKey,
    spriteKey: enemyType.spriteKey,
    hasWater: def.grid.some((row) => row.includes('~')),
    hasOpenLayout: (def.extraHunterOpenings?.length ?? 0) > 0,
  };
}

/** The surface a maze's footsteps use on land, from audio.json's footsteps.byCave. */
export function landSurface(list: AudioList, audioKey: string): string {
  return lookUp(list.footsteps.byCave, audioKey, 'footsteps.byCave');
}

export function caveMusic(list: AudioList, audioKey: string): SoundFile {
  return { key: musicKey(audioKey), files: audioFiles(lookUp(list.music, audioKey, 'music')) };
}

export function caveAmbience(list: AudioList, audioKey: string): SoundFile {
  return { key: ambienceKey(audioKey), files: audioFiles(lookUp(list.ambience, audioKey, 'ambience')) };
}

/** A maze's effects: its hunters' shout and its footsteps (plus the water ones where it has water). */
export function caveEffects(list: AudioList, info: MazeAssetInfo): SoundFile[] {
  const surfaces = [landSurface(list, info.audioKey)];
  if (info.hasWater) surfaces.push(list.footsteps.onWaterTiles);
  const names = [alertSfx(info.spriteKey)];
  for (const surface of surfaces) {
    for (let variant = 1; variant <= STEP_VARIANTS; variant++) names.push(stepSfx(surface, variant));
  }
  return names.map((name) => effect(list, name));
}

// ---------------------------------------------------------------------------
// What the build ships.

/**
 * Every file in public/ the game can load, plus the font licence, sorted, each once. The build copies exactly these into
 * dist/ (vite.config.ts); a missing file stops the build there. `demoIds`: the cards' demo mazes.
 */
export function shippedFiles(mazes: readonly MazeAssetInfo[], list: AudioList, demoIds: readonly string[]): string[] {
  const files = new Set<string>([...bootFiles(), FONT_LICENCE_FILE, ...titleFiles(), ...introFiles(), ...ladderFiles()]);
  for (const demoId of demoIds) for (const image of demoImages(demoId)) files.add(image.file);
  const sounds = [logoSting(list), titleMusic(list), introMusic(list), ...commonSounds(list), ...ladderSounds(list)];
  for (const maze of mazes) {
    for (const image of mazeImages(maze.mazeId)) files.add(image.file);
    if (maze.hasOpenLayout) for (const image of mazeImages(mazeArtId(maze.mazeId, 'open'))) files.add(image.file);
    sounds.push(caveMusic(list, maze.audioKey), caveAmbience(list, maze.audioKey), ...caveEffects(list, maze));
  }
  for (const sound of sounds) for (const file of sound.files) files.add(file);
  return [...files].sort();
}

// ---------------------------------------------------------------------------
// Helpers.

/** An effect's files, from audio.json's sfx table; its key in the audio cache is its name. */
function effect(list: AudioList, name: string): SoundFile {
  return { key: name, files: audioFiles(lookUp(list.sfx, name, 'sfx')) };
}

function lookUp(table: Readonly<Record<string, string>>, key: string, what: string): string {
  const value = table[key];
  if (value === undefined) throw new Error(`audio.json: no "${key}" in ${what}`);
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringTable(value: unknown, what: string): Record<string, string> {
  if (!isRecord(value)) throw new Error(`audio.json: "${what}" must be an object`);
  const table: Record<string, string> = {};
  for (const [key, path] of Object.entries(value)) {
    if (typeof path !== 'string') throw new Error(`audio.json: "${what}.${key}" must be a string`);
    table[key] = path;
  }
  return table;
}
