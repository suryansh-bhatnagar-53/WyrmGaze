// The asset pack and the manifest (src/game/assets/manifest.ts) against the files in public/.
// The pack is generated output (tools/art, tools/audio): when one of these fails, the pack or
// the manifest is wrong, never fix it by hand-editing a PNG, JSON or audio file.
import { describe, expect, it } from 'vitest';
import { publicFileExists, readDemoDefs, readMazeDefs, readProjectText, readPublicBytes, readPublicJson } from '../../scripts/publicFiles.js';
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
  LAVA_SPREAD_SFX,
  MAZE_ART_HEIGHT,
  MAZE_ART_WIDTH,
  PLACEHOLDER_SFX,
  SFX,
  TRIAL_FRAMES,
  alertSfx,
  audioFiles,
  bootFiles,
  commonSounds,
  demoImages,
  ladderSounds,
  mazeAssetInfo,
  mazeImages,
  readAudioList,
  shippedFiles,
  type AtlasFile,
} from '../../src/game/assets/manifest';
import { BLINK_AT_MS, BLINK_MS, LAND_AT_MS, coinPose, eyesBlinkFrame } from '../../src/game/coinTossTimeline';
import { allDemoMazes, allEnemyTypes, allEnvironments, allMazes } from '../../src/game/content';
import { gazeEyeFrame } from '../../src/game/gazeTimeline';
import { readLadderSpec } from '../../src/game/ladderTimeline';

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

  it('leave out what the game never loads: previews, the logo and title screen (Milestone 5), the eye glow', () => {
    expect(shipped.filter((file) => file.endsWith('.preview.png'))).toEqual([]);
    expect(shipped.filter((file) => file.startsWith('assets/logo/'))).toEqual([]);
    expect(shipped.filter((file) => file.startsWith('assets/title/') || file.includes('/0_title.'))).toEqual([]);
    expect(shipped).not.toContain('assets/hud/wyrm_eyes_emissive.png');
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
  it('is only the atlases and the sound list: the ladder and every sound load later, in the background', () => {
    const expected = new Set([...Object.values(ATLASES).flatMap((atlas) => [atlas.image, atlas.frames]), AUDIO_LIST_FILE]);
    expect(new Set(bootFiles())).toEqual(expected);
    expect(bootFiles().filter((file) => file.startsWith('assets/ladder/') || /\.(ogg|mp3)$/.test(file))).toEqual([]);
  });

  // About 25 KB since pack v1.6 added the trial, coin and rune atlases (about 8 KB). The budget is
  // 600 KB with the code (section 10 of CLAUDE.md); this keeps big files out of it by mistake.
  it('stays small: at most 30 KB of files besides the code', () => {
    const bytes = bootFiles().reduce((sum, file) => sum + readPublicBytes(file).length, 0);
    expect(bytes).toBeLessThanOrEqual(30_000);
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
    // A stand-in's name isn't in the pack yet (next test); its stand-in must be.
    for (const name of names) expect(audioList.sfx, name).toHaveProperty([PLACEHOLDER_SFX[name] ?? name]);
  });

  it('loads each effect from its own files, and a stand-in from its stand-in’s, under its own name', () => {
    for (const sound of commonSounds(audioList)) {
      const source = PLACEHOLDER_SFX[sound.key] ?? sound.key;
      expect(sound.files, sound.key).toEqual(audioFiles(audioList.sfx[source] ?? ''));
    }
    const beam = commonSounds(audioList).find((sound) => sound.key === SFX.beamReveal);
    expect(beam?.files).toEqual(['assets/audio/sfx/beam_reveal.ogg', 'assets/audio/sfx/beam_reveal.mp3']);
    const bow = commonSounds(audioList).find((sound) => sound.key === SFX.hatchlingsBow);
    expect(bow?.files).toEqual(['assets/audio/sfx/rune_pickup.ogg', 'assets/audio/sfx/rune_pickup.mp3']);
  });

  // Reminders: these fail on purpose when asset pack v1.7 arrives, to say which stand-in to remove.
  it('still needs each stand-in sound (when the pack has one, delete its PLACEHOLDER_SFX line)', () => {
    for (const name of Object.keys(PLACEHOLDER_SFX)) {
      expect(audioList.sfx[name], `${name} has arrived: remove its stand-in`).toBeUndefined();
    }
  });

  it('still needs the stand-in bow (when sprites/hatchling.json arrives, load it and draw bow0 / bow1 from it)', () => {
    expect(publicFileExists('assets/sprites/hatchling.json'), 'sprites/hatchling has arrived: replace standInBow() in actorView.ts').toBe(false);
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
