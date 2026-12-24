// The asset pack and the manifest (src/game/assets/manifest.ts) against the files in public/.
// The pack is generated output (tools/art, tools/audio): when one of these fails, the pack or
// the manifest is wrong, never fix it by hand-editing a PNG, JSON or audio file.
import { describe, expect, it } from 'vitest';
import {
  gzippedSize,
  publicFileExists,
  readDemoDefs,
  readMazeDefs,
  readProjectText,
  readPublicBytes,
  readPublicJson,
} from '../../scripts/publicFiles.js';
import type { MazeDef } from '../../src/core/maze';
import {
  ATLASES,
  AUDIO_LIST_FILE,
  LADDER_ATLASES,
  LADDER_IMAGES,
  LADDER_SFX,
  LADDER_SPEC,
  DEMO_ART_HEIGHT,
  DEMO_ART_WIDTH,
  DRAKE_STEP_SFX,
  FONTS,
  FONT_LICENCE_FILE,
  INTRO_CUES,
  INTRO_POSTER,
  INTRO_VIDEO_FILE,
  LAVA_SPREAD_SFX,
  LOGO_ATLAS,
  LOGO_STING_SFX,
  MAZE_ART_HEIGHT,
  MAZE_ART_WIDTH,
  SFX,
  TITLE_EYES,
  TITLE_IMAGES,
  TITLE_SPEC,
  TITLE_VIDEO_FILE,
  TRIAL_FRAMES,
  alertSfx,
  atlasFrameLists,
  audioFiles,
  bootFiles,
  commonSounds,
  demoImages,
  introMusic,
  ladderSounds,
  logoSting,
  mazeArtId,
  mazeAssetInfo,
  mazeImages,
  readAtlasFrames,
  readAudioList,
  shippedFiles,
  titleMusic,
  type AtlasFile,
  type MazeLayer,
} from '../../src/game/assets/manifest';
import { BLINK_AT_MS, BLINK_MS, LAND_AT_MS, coinPose, eyesBlinkFrame } from '../../src/game/coinTossTimeline';
import { allDemoMazes, allEnemyTypes, allEnvironments, allMazes, allOpenLayouts, mazeLayoutById } from '../../src/game/content';
import { gazeEyeFrame, type BowFrame } from '../../src/game/gazeTimeline';
import { readIntroCues } from '../../src/game/introTimeline';
import { readLadderSpec } from '../../src/game/ladderTimeline';
import { decodePng, differingPixels, type PngPixels } from './pngPixels';

const audioList = readAudioList(readPublicJson(AUDIO_LIST_FILE));
const mazeInfo = (readMazeDefs() as MazeDef[]).map((def) => mazeAssetInfo(def, allEnvironments(), allEnemyTypes()));
const demoIds = (readDemoDefs() as MazeDef[]).map((def) => def.id);
const shipped = shippedFiles(mazeInfo, audioList, demoIds);

/** A PNG's size, from its IHDR chunk: width at byte 16, height at byte 20, big-endian. */
function pngSize(bytes: Uint8Array): { width: number; height: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

function frameNames(atlas: AtlasFile): string[] {
  const json = readPublicJson(atlas.frames) as { frames: Record<string, unknown> };
  return Object.keys(json.frames);
}

describe('the shipped files (what the build copies into dist/)', () => {
  it('all exist in public/', () => {
    const missing = shipped.filter((file) => !publicFileExists(file));
    expect(missing).toEqual([]);
  });

  it('cover every maze and every atlas', () => {
    expect(mazeInfo.map((info) => info.mazeId)).toEqual(allMazes().map((maze) => maze.id));
    for (const maze of allMazes()) {
      for (const image of mazeImages(maze.id)) expect(shipped).toContain(image.file);
    }
    for (const atlas of Object.values(ATLASES)) {
      expect(shipped).toContain(atlas.image);
      expect(shipped).toContain(atlas.frames);
    }
  });

  it("cover every card demo's maze art (src/data/demos/)", () => {
    expect(demoIds).toEqual(allDemoMazes().map((maze) => maze.id));
    expect(demoIds.length).toBe(4);
    for (const demoId of demoIds) {
      for (const image of demoImages(demoId)) expect(shipped).toContain(image.file);
    }
  });

  it('include the ladder: ladder.json, its images, atlases and sounds', () => {
    expect(shipped).toContain(LADDER_SPEC.file);
    for (const image of Object.values(LADDER_IMAGES)) expect(shipped).toContain(image.file);
    for (const atlas of Object.values(LADDER_ATLASES)) {
      expect(shipped).toContain(atlas.image);
      expect(shipped).toContain(atlas.frames);
    }
    for (const sound of ladderSounds(audioList)) for (const file of sound.files) expect(shipped).toContain(file);
  });

  it('leave out what the game never loads: previews and the still logo', () => {
    expect(shipped.filter((file) => file.endsWith('.preview.png'))).toEqual([]);
    expect(shipped).not.toContain('assets/logo/suryabit_logo.png');
  });

  it("include the eyes' glow and the particles, both layers each (phase 6)", () => {
    for (const file of [
      'assets/hud/wyrm_eyes_emissive.png',
      'assets/sprites/particles.png',
      'assets/sprites/particles_emissive.png',
      'assets/sprites/particles.json',
    ]) {
      expect(shipped).toContain(file);
    }
  });

  it("include the UI kit (both layers, one JSON) and the slider's tick (Options, phase 4)", () => {
    for (const file of ['assets/ui/kit.png', 'assets/ui/kit_emissive.png', 'assets/ui/kit.json']) expect(shipped).toContain(file);
    expect(shipped.filter((file) => file.includes('ui_slider_tick')).length).toBeGreaterThan(0);
  });

  it('include the logo, its sting, the title screen (video included) and the title theme', () => {
    for (const file of [LOGO_ATLAS.image, LOGO_ATLAS.frames, TITLE_SPEC.file, TITLE_EYES.image, TITLE_EYES.frames, TITLE_VIDEO_FILE]) {
      expect(shipped).toContain(file);
    }
    for (const image of Object.values(TITLE_IMAGES)) expect(shipped).toContain(image.file);
    for (const sound of [logoSting(audioList), titleMusic(audioList)]) for (const file of sound.files) expect(shipped).toContain(file);
    expect(titleMusic(audioList).files).toEqual(['assets/audio/music/0_title.ogg', 'assets/audio/music/0_title.mp3']);
  });

  it('include the intro: the video, the poster, the cues and the soundtrack', () => {
    for (const file of [INTRO_VIDEO_FILE, INTRO_POSTER.file, INTRO_CUES.file]) expect(shipped).toContain(file);
    expect(introMusic(audioList).files).toEqual(['assets/audio/music/intro.ogg', 'assets/audio/music/intro.mp3']);
    for (const file of introMusic(audioList).files) expect(shipped).toContain(file);
  });

  it("include everything index.html itself uses (with copyPublicDir off, nothing else from public/ ships)", () => {
    const html = readProjectText('index.html');
    const references = [...html.matchAll(/\b(?:src|href)="([^"]+)"/g)].map((match) => match[1] ?? '');
    expect(references.length).toBeGreaterThan(0);
    // The module entry is bundled by Vite; data: URLs (the empty favicon) need no file.
    const local = references.filter((ref) => ref !== '/src/main.ts' && !ref.startsWith('data:'));
    for (const ref of local) expect(shipped).toContain(ref.replace(/^\.?\//, ''));
  });
});

describe('the first load (BootScene, before "Press any key")', () => {
  it('is only the atlases, the fonts, the logo and the sound list: the title screen, the intro, the ladder and every sound load later', () => {
    const expected = new Set([
      ...Object.values(ATLASES).flatMap((atlas) => [atlas.image, atlas.frames]),
      ...Object.values(FONTS).flatMap((font) => [font.image, font.data]),
      LOGO_ATLAS.image,
      LOGO_ATLAS.frames,
      AUDIO_LIST_FILE,
    ]);
    expect(new Set(bootFiles())).toEqual(expected);
    const later = (file: string): boolean =>
      ['assets/ladder/', 'assets/title/', 'assets/intro/'].some((folder) => file.startsWith(folder)) || /\.(ogg|mp3|mp4)$/.test(file);
    expect(bootFiles().filter(later)).toEqual([]);
  });

  /**
   * Bytes over the wire, as GitHub Pages serves them: a PNG as it is (already compressed), a text
   * file (JSON, XML) gzipped. The fonts' XML is 48 KB on disk but about 5 KB gzipped.
   */
  function wireBytes(file: string): number {
    const bytes = readPublicBytes(file);
    return file.endsWith('.png') ? bytes.length : gzippedSize(bytes);
  }

  // About 37 KB: the atlases and the sound list about 13 KB (the UI kit about 1 KB since phase 4),
  // pack v1.8's fonts about 14 KB, the logo about 9 KB (phase 3). The budget is 600 KB with the code
  // (section 10 of CLAUDE.md); 45 KB (D16) keeps big files out by mistake.
  it('stays small: at most 45 KB over the wire besides the code', () => {
    const bytes = bootFiles().reduce((sum, file) => sum + wireBytes(file), 0);
    expect(bytes).toBeLessThanOrEqual(45_000);
  });

  // BootScene loads each atlas as an image and adds the frames itself (phase 7), so a frame list
  // the glow layers share is fetched once. Its plain x, y, w, h are only right for frames that are
  // neither trimmed nor rotated: these tests fail if a pack ever ships one.
  it('fetches each shared frame list once: one list per base sheet, the glow layers use it too', () => {
    expect(atlasFrameLists()).toEqual([...new Set(Object.values(ATLASES).map((atlas) => atlas.frames))]);
    expect(atlasFrameLists().length).toBeLessThan(Object.values(ATLASES).length);
  });

  it("reads every boot atlas's frame list: every frame plain, inside its image", () => {
    for (const list of atlasFrameLists()) {
      const json = readPublicJson(list) as { frames: Record<string, { trimmed?: boolean; rotated?: boolean }> };
      const frames = readAtlasFrames(json);
      expect(frames, list).not.toBeNull();
      expect(frames?.map((frame) => frame.name)).toEqual(Object.keys(json.frames));
      for (const [name, entry] of Object.entries(json.frames)) {
        expect(entry.trimmed ?? false, `${list} ${name} trimmed`).toBe(false);
        expect(entry.rotated ?? false, `${list} ${name} rotated`).toBe(false);
      }
      for (const atlas of Object.values(ATLASES).filter((sheet) => sheet.frames === list)) {
        const { width, height } = pngSize(readPublicBytes(atlas.image));
        const outside = (frames ?? []).filter((f) => f.x < 0 || f.y < 0 || f.w <= 0 || f.h <= 0 || f.x + f.w > width || f.y + f.h > height);
        expect(outside, atlas.image).toEqual([]);
      }
    }
  });

  it('refuses a broken frame list (BootScene then counts the sheet as missing)', () => {
    expect(readAtlasFrames(null)).toBeNull();
    expect(readAtlasFrames({})).toBeNull();
    expect(readAtlasFrames({ frames: [] })).toBeNull();
    expect(readAtlasFrames({ frames: { a: { frame: { x: 0, y: 0, w: 8 } } } })).toBeNull();
    expect(readAtlasFrames({ frames: { a: { frame: { x: 0, y: 0, w: 8, h: 8 } } } })).toEqual([{ name: 'a', x: 0, y: 0, w: 8, h: 8 }]);
  });
});

describe('the logo and the title screen (Milestone 5, phase 3)', () => {
  it('the logo flicker has four whole-screen frames', () => {
    expect(frameNames(LOGO_ATLAS)).toEqual(['flicker0', 'flicker1', 'flicker2', 'flicker3']);
    expect(pngSize(readPublicBytes(LOGO_ATLAS.image))).toEqual({ width: 4 * 480, height: 270 });
  });

  it('the poster covers the screen, and the wordmark sits centred where title.json puts it (the stand-in centres it)', () => {
    expect(pngSize(readPublicBytes(TITLE_IMAGES.poster.file))).toEqual({ width: 480, height: 270 });
    const json = readPublicJson(TITLE_SPEC.file) as { wordmark: { x: number; y: number; w: number; h: number } };
    expect(pngSize(readPublicBytes(TITLE_IMAGES.wordmark.file))).toEqual({ width: json.wordmark.w, height: json.wordmark.h });
    expect(json.wordmark.x).toBe((480 - json.wordmark.w) / 2);
    expect(json.wordmark.y).toBe(10);
  });

  it("audio.json has the logo's sting and the title theme", () => {
    expect(audioList.sfx).toHaveProperty([LOGO_STING_SFX]);
    expect(audioList.title).toBe('music/0_title');
  });
});

describe('the intro (pack v1.9.1, ASSETS.md "The intro")', () => {
  /** The top-level boxes of an MP4 file, in order: each starts with its size (4 bytes) and type (4 letters). */
  function mp4Boxes(bytes: Uint8Array): string[] {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const boxes: string[] = [];
    let offset = 0;
    while (offset + 8 <= bytes.length) {
      boxes.push(String.fromCharCode(...bytes.subarray(offset + 4, offset + 8)));
      const size = view.getUint32(offset);
      // 1: a 64-bit size follows the type; 0: the box runs to the end of the file.
      const length = size === 1 ? Number(view.getBigUint64(offset + 8)) : size === 0 ? bytes.length - offset : size;
      if (length < 8) throw new Error(`MP4 box "${boxes.at(-1) ?? ''}" at ${offset} has a broken size`);
      offset += length;
    }
    return boxes;
  }

  it('the video is an MP4 with its index (moov) before the pictures (mdat), so it can stream', () => {
    const boxes = mp4Boxes(readPublicBytes(INTRO_VIDEO_FILE));
    expect(boxes[0]).toBe('ftyp');
    expect(boxes).toContain('mdat');
    expect(boxes.indexOf('moov')).toBeGreaterThan(-1);
    expect(boxes.indexOf('moov')).toBeLessThan(boxes.indexOf('mdat'));
  });

  it('the poster is the video size, 960×540 (drawn at half size)', () => {
    expect(pngSize(readPublicBytes(INTRO_POSTER.file))).toEqual({ width: 960, height: 540 });
  });

  it('audio.json has the soundtrack, and it is not in the loops list (it plays once)', () => {
    expect(audioList.intro).toBe('music/intro');
    const json = readPublicJson(AUDIO_LIST_FILE) as { loops: string[] };
    expect(json.loops).not.toContain('intro');
  });

  it("the cues file reads: 5 shakes and 3 flashes, each over before the video's end (184.93 s)", () => {
    const cues = readIntroCues(readPublicJson(INTRO_CUES.file));
    expect(cues.filter((cue) => cue.kind === 'shake').length).toBe(5);
    expect(cues.filter((cue) => cue.kind === 'flash').length).toBe(3);
    for (const cue of cues) expect(cue.atS + cue.durationS).toBeLessThan(184.93);
  });

  it("each shake's strength is px / 4, as ASSETS.md says (the game reads px)", () => {
    const json = readPublicJson(INTRO_CUES.file) as { events: { kind: string; px?: number; strength: number }[] };
    for (const event of json.events.filter((candidate) => candidate.kind === 'shake')) {
      expect(event.strength).toBeCloseTo((event.px ?? 0) / 4);
    }
  });
});

describe('the fonts (pack v1.8, ASSETS.md "Fonts")', () => {
  it('ship as PNG + BMFont XML (what Phaser reads), never the .fnt text files', () => {
    for (const font of Object.values(FONTS)) {
      expect(shipped).toContain(font.image);
      expect(shipped).toContain(font.data);
    }
    expect(shipped.filter((file) => file.endsWith('.fnt'))).toEqual([]);
  });

  it("ship with Cinzel's licence (the OFL asks for it with any version of the font)", () => {
    expect(shipped).toContain(FONT_LICENCE_FILE);
    expect(new TextDecoder().decode(readPublicBytes(FONT_LICENCE_FILE))).toContain('SIL OPEN FONT LICENSE');
  });

  it('name their own glyph sheet, at the size the XML says', () => {
    for (const font of Object.values(FONTS)) {
      const xml = new TextDecoder().decode(readPublicBytes(font.data));
      const page = /<page id="0" file="([^"]+)"/.exec(xml)?.[1];
      expect(page, font.data).toBe(font.image.split('/').pop());
      const scale = /<common\b[^>]*scaleW="(\d+)"[^>]*scaleH="(\d+)"/.exec(xml);
      expect(pngSize(readPublicBytes(font.image)), font.image).toEqual({ width: Number(scale?.[1]), height: Number(scale?.[2]) });
    }
  });
});

describe('the ladder (ASSETS.md "Ladder transition"; tools/art/ladder.py export)', () => {
  const spec = readLadderSpec(readPublicJson(LADDER_SPEC.file));

  it('has the strip and bottom piece at the sizes ladder.json gives', () => {
    expect(pngSize(readPublicBytes(LADDER_IMAGES.strip.file))).toEqual({ width: spec.strip.w, height: spec.strip.h });
    expect(pngSize(readPublicBytes(LADDER_IMAGES.bottom.file))).toEqual({ width: spec.bottom.w, height: spec.bottom.h });
  });

  it("names the same image files as ladder.json", () => {
    const json = readPublicJson(LADDER_SPEC.file) as { strip: { image: string }; bottom: { image: string } };
    expect(LADDER_IMAGES.strip.file).toBe(`assets/ladder/${json.strip.image}`);
    expect(LADDER_IMAGES.bottom.file).toBe(`assets/ladder/${json.bottom.image}`);
  });

  it("has the hero's climb and land frames (and the glow the same frames), and four flame frames", () => {
    expect(frameNames(LADDER_ATLASES.hero)).toEqual([...spec.hero.climbFrames, spec.hero.landFrame]);
    expect(LADDER_ATLASES.heroGlow.frames).toBe(LADDER_ATLASES.hero.frames);
    expect(frameNames(LADDER_ATLASES.flame)).toEqual(['flame0', 'flame1', 'flame2', 'flame3']);
    for (const frame of spec.climb.stepSoundOnFrames) expect(spec.hero.climbFrames).toContain(frame);
  });

  it("plays the sounds ladder.json names, and audio.json has each of them", () => {
    const json = readPublicJson(LADDER_SPEC.file) as { sounds: { step: string[]; loop: string; land: string } };
    expect([...LADDER_SFX.steps]).toEqual(json.sounds.step);
    expect(LADDER_SFX.loop).toBe(json.sounds.loop);
    expect(LADDER_SFX.land).toBe(json.sounds.land);
    for (const name of [...LADDER_SFX.steps, LADDER_SFX.loop, LADDER_SFX.land]) expect(audioList.sfx, name).toHaveProperty([name]);
  });
});

describe('maze art (tools/art/render_mazes.py; re-run it when a grid changes)', () => {
  it.each(allMazes().map((maze) => maze.id))('%s has four layers at 464 × 240', (mazeId) => {
    for (const image of mazeImages(mazeId)) {
      expect(pngSize(readPublicBytes(image.file)), image.file).toEqual({ width: MAZE_ART_WIDTH, height: MAZE_ART_HEIGHT });
    }
  });

  it.each(allDemoMazes().map((maze) => maze.id))('the card demo %s has four layers at 240 × 112', (demoId) => {
    for (const image of demoImages(demoId)) {
      expect(pngSize(readPublicBytes(image.file)), image.file).toEqual({ width: DEMO_ART_WIDTH, height: DEMO_ART_HEIGHT });
    }
  });

  it.each(allOpenLayouts().map((maze) => maze.id))("%s's open layout has its own four layers at 464 × 240, which ship", (mazeId) => {
    const art = mazeArtId(mazeId, 'open');
    expect(art).toBe(`${mazeId}-open`);
    for (const image of mazeImages(art)) {
      expect(pngSize(readPublicBytes(image.file)), image.file).toEqual({ width: MAZE_ART_WIDTH, height: MAZE_ART_HEIGHT });
      expect(shipped).toContain(image.file);
    }
  });
});

describe("the Forge's open layout art (tools/art/render_open_layouts.py; re-run it after render_mazes.py)", () => {
  // Both renders share the base grid's pits (minus the openings) and props, so they differ only
  // round the five cooled pits: the light layer as far as a pit's glow reached (70 px, Suryansh's
  // choice: a cooled pit stops glowing), every other layer within one tile.
  const openings = mazeLayoutById('obsidian-forge', 'open').openings;
  const layer = (art: string, name: MazeLayer): PngPixels =>
    decodePng(readPublicBytes(mazeImages(art).find((image) => image.file.endsWith(`.${name}.png`))?.file ?? ''));
  const changes = (name: MazeLayer): { x: number; y: number }[] =>
    differingPixels(layer('obsidian-forge', name), layer(mazeArtId('obsidian-forge', 'open'), name));
  const tilesFromAnOpening = ({ x, y }: { x: number; y: number }): number =>
    Math.min(...openings.map((o) => Math.max(Math.abs(Math.floor(x / 16) - o.x), Math.abs(Math.floor(y / 16) - o.y))));
  const pixelsFromAnOpening = ({ x, y }: { x: number; y: number }): number =>
    Math.min(...openings.map((o) => Math.hypot(x - (o.x * 16 + 8), y - (o.y * 16 + 8))));

  it('differs in albedo and emissive only within 1 tile of an opening, and not at all in receive', () => {
    for (const name of ['albedo', 'emissive'] as const) {
      const changed = changes(name);
      expect(changed.length, name).toBeGreaterThan(0);
      expect(Math.max(...changed.map(tilesFromAnOpening)), name).toBeLessThanOrEqual(1);
    }
    expect(changes('receive')).toEqual([]);
  });

  it("differs in baked light only within a cooled pit's glow (70 px) of an opening", () => {
    const changed = changes('light');
    expect(changed.length).toBeGreaterThan(0);
    expect(Math.max(...changed.map(pixelsFromAnOpening))).toBeLessThanOrEqual(71);
  });

  it('draws the opened tiles as plain floor: the base layout shows them as glowing lava, the open one with no glow', () => {
    const [baseGlow, openGlow] = [layer('obsidian-forge', 'emissive'), layer(mazeArtId('obsidian-forge', 'open'), 'emissive')];
    const glowIn = (image: PngPixels, tile: { x: number; y: number }): number => {
      let lit = 0;
      for (let y = tile.y * 16; y < tile.y * 16 + 16; y++) {
        for (let x = tile.x * 16; x < tile.x * 16 + 16; x++) {
          const at = (y * image.width + x) * image.channels;
          if ((image.data[at] ?? 0) + (image.data[at + 1] ?? 0) + (image.data[at + 2] ?? 0) > 0) lit += 1;
        }
      }
      return lit;
    };
    for (const tile of openings) {
      expect(glowIn(baseGlow, tile), `base (${tile.x}, ${tile.y})`).toBeGreaterThan(50);
      expect(glowIn(openGlow, tile), `open (${tile.x}, ${tile.y})`).toBe(0);
    }
  });
});

describe('atlas frames', () => {
  it('the actors (and their glow) have the hero and every enemy spriteKey', () => {
    const frames = frameNames(ATLASES.actors);
    expect(frames).toContain('hero');
    for (const enemyType of allEnemyTypes()) expect(frames, enemyType.id).toContain(enemyType.spriteKey);
    expect(ATLASES.actorsGlow.frames).toBe(ATLASES.actors.frames);
  });

  it('the Wyrm has five look frames and The Gaze its own, the hearts and runes full and empty, the lava eight', () => {
    const looks = ['-2', '-1', '+0', '+1', '+2'];
    expect(frameNames(ATLASES.wyrmEyes)).toEqual([...looks.map((look) => `look${look}`), ...looks.map((look) => `wide${look}`), 'half', 'shut']);
    expect(frameNames(ATLASES.hearts)).toEqual(['full', 'empty']);
    expect(frameNames(ATLASES.runes)).toEqual(['full', 'empty']);
    expect(frameNames(ATLASES.lava)).toEqual(['lava0', 'lava1', 'lava2', 'lava3', 'lava4', 'lava5', 'lava6', 'lava7']);
  });

  it('has every eye frame The Gaze and the coin toss ask for', () => {
    const frames = frameNames(ATLASES.wyrmEyes);
    for (const phase of ['shut', 'warning', 'open'] as const) {
      for (const look of ['-2', '-1', '+0', '+1', '+2']) expect(frames, `${phase} ${look}`).toContain(gazeEyeFrame(phase, look));
    }
    for (let ms = BLINK_AT_MS; ms < BLINK_AT_MS + BLINK_MS; ms++) {
      const blink = eyesBlinkFrame(ms);
      if (blink !== null) expect(frames).toContain(blink);
    }
  });

  it('Sealed Gate (sprites/trial, and its glow the same frames) has the rune stones, the seal and its four breaking frames', () => {
    expect(frameNames(ATLASES.trial)).toEqual([...TRIAL_FRAMES.runes, TRIAL_FRAMES.seal, ...TRIAL_FRAMES.unseal]);
    expect(ATLASES.trialGlow.frames).toBe(ATLASES.trial.frames);
  });

  it("The Gaze's hatchling (sprites/hatchling, and its glow the same frames, 16 × 16) has every bow frame", () => {
    const frames: readonly BowFrame[] = ['bow0', 'bow1'];
    expect(frameNames(ATLASES.hatchling)).toEqual(frames);
    expect(ATLASES.hatchlingGlow.frames).toBe(ATLASES.hatchling.frames);
    expect(pngSize(readPublicBytes(ATLASES.hatchling.image))).toEqual({ width: 32, height: 16 });
    expect(pngSize(readPublicBytes(ATLASES.hatchlingGlow.image))).toEqual({ width: 32, height: 16 });
  });

  it('the coin (sprites/coin, and its glow the same frames) has every frame the toss shows', () => {
    const frames = frameNames(ATLASES.coin);
    expect(frames).toEqual(['eye', 'flame', 'edge0', 'edge1', 'edge2']);
    expect(ATLASES.coinGlow.frames).toBe(ATLASES.coin.frames);
    for (const result of ['challenge', 'lavaRush'] as const) {
      for (let ms = 0; ms <= LAND_AT_MS; ms += 4) expect(frames).toContain(coinPose(ms, result).frame);
    }
  });
});

describe('audio.json', () => {
  it("has every cave's music, ambience and footstep surface (environments.json audioKey)", () => {
    for (const environment of allEnvironments()) {
      expect(audioList.music, environment.id).toHaveProperty([environment.audioKey]);
      expect(audioList.ambience, environment.id).toHaveProperty([environment.audioKey]);
      expect(audioList.footsteps.byCave, environment.id).toHaveProperty([environment.audioKey]);
    }
  });

  it("has every effect the game plays, and each enemy type's alert_<spriteKey>", () => {
    const names = [
      ...Object.values(SFX),
      ...LAVA_SPREAD_SFX,
      ...DRAKE_STEP_SFX,
      ...allEnemyTypes().map((type) => alertSfx(type.spriteKey)),
    ];
    for (const name of names) expect(audioList.sfx, name).toHaveProperty([name]);
  });

  it('loads each effect from its own files (pack v1.7 replaced the last stand-in, the bow)', () => {
    for (const sound of commonSounds(audioList)) expect(sound.files, sound.key).toEqual(audioFiles(audioList.sfx[sound.key] ?? ''));
    const beam = commonSounds(audioList).find((sound) => sound.key === SFX.beamReveal);
    expect(beam?.files).toEqual(['assets/audio/sfx/beam_reveal.ogg', 'assets/audio/sfx/beam_reveal.mp3']);
    const bow = commonSounds(audioList).find((sound) => sound.key === SFX.hatchlingsBow);
    expect(bow?.files).toEqual(['assets/audio/sfx/hatchlings_bow.ogg', 'assets/audio/sfx/hatchlings_bow.mp3']);
  });

  it('ships every sound in both formats', () => {
    const audio = shipped.filter((file) => file.startsWith('assets/audio/') && file !== AUDIO_LIST_FILE);
    const withoutExtension = new Set(audio.map((file) => file.replace(/\.(ogg|mp3)$/, '')));
    expect(audio.length).toBe(withoutExtension.size * 2);
  });

  it('refuses a broken list with a clear message', () => {
    expect(() => readAudioList({})).toThrow(/footsteps/);
    expect(() => readAudioList({ footsteps: { byCave: {}, onWaterTiles: 'water' }, music: [], ambience: {}, sfx: {} })).toThrow(
      /"music" must be an object/,
    );
  });
});
