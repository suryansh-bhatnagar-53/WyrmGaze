// The asset pack and the manifest (src/game/assets/manifest.ts) against the files in public/.
// The pack is generated output (tools/art, tools/audio): when one of these fails, the pack or
// the manifest is wrong, never fix it by hand-editing a PNG, JSON or audio file.
import { describe, expect, it } from 'vitest';
import { publicFileExists, readMazeDefs, readProjectText, readPublicBytes, readPublicJson } from '../../scripts/publicFiles.js';
import type { MazeDef } from '../../src/core/maze';
import {
  ATLASES,
  AUDIO_LIST_FILE,
  LAVA_SPREAD_SFX,
  MAZE_ART_HEIGHT,
  MAZE_ART_WIDTH,
  SFX,
  alertSfx,
  mazeAssetInfo,
  mazeImages,
  readAudioList,
  shippedFiles,
  type AtlasFile,
} from '../../src/game/assets/manifest';
import { allEnemyTypes, allEnvironments, allMazes } from '../../src/game/content';

const audioList = readAudioList(readPublicJson(AUDIO_LIST_FILE));
const mazeInfo = (readMazeDefs() as MazeDef[]).map((def) => mazeAssetInfo(def, allEnvironments(), allEnemyTypes()));
const shipped = shippedFiles(mazeInfo, audioList);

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

  it('leave out what the game never loads: previews, the logo (Milestone 5), the eye glow', () => {
    expect(shipped.filter((file) => file.endsWith('.preview.png'))).toEqual([]);
    expect(shipped.filter((file) => file.startsWith('assets/logo/'))).toEqual([]);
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

describe('maze art (tools/art/render_mazes.py; re-run it when a grid changes)', () => {
  it.each(allMazes().map((maze) => maze.id))('%s has four layers at 464 × 240', (mazeId) => {
    for (const image of mazeImages(mazeId)) {
      expect(pngSize(readPublicBytes(image.file)), image.file).toEqual({ width: MAZE_ART_WIDTH, height: MAZE_ART_HEIGHT });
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

  it('the Wyrm has five look frames, the hearts full and empty, the lava eight', () => {
    expect(frameNames(ATLASES.wyrmEyes)).toEqual(['look-2', 'look-1', 'look+0', 'look+1', 'look+2']);
    expect(frameNames(ATLASES.hearts)).toEqual(['full', 'empty']);
    expect(frameNames(ATLASES.lava)).toEqual(['lava0', 'lava1', 'lava2', 'lava3', 'lava4', 'lava5', 'lava6', 'lava7']);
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
    const names = [...Object.values(SFX), ...LAVA_SPREAD_SFX, ...allEnemyTypes().map((type) => alertSfx(type.spriteKey))];
    for (const name of names) expect(audioList.sfx, name).toHaveProperty([name]);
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
