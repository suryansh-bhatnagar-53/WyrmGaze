import { describe, expect, it } from 'vitest';
import { mazeImages } from '../../src/game/assets/manifest';
import { MAZE_ART_TRIES, MAZE_LAYER_XHR, MazeArtLedger } from '../../src/game/assets/mazeArtLedger';

const FORGE = 'obsidian-forge';
const FORGE_LAYERS = mazeImages(FORGE);
const FORGE_FILES = FORGE_LAYERS.map((layer) => layer.file);

/** A stand-in for Phaser's texture manager: the texture keys that have loaded. */
function textureManager(): { readonly keys: Set<string>; readonly isLoaded: (key: string) => boolean } {
  const keys = new Set<string>();
  return { keys, isLoaded: (key) => keys.has(key) };
}

/** What AssetScene does when the loader finishes a file: the texture exists, then FILE_COMPLETE. */
function load(ledger: MazeArtLedger, textures: { keys: Set<string> }, key: string): void {
  textures.keys.add(key);
  ledger.fileLoaded(key);
}

describe('maze art loading (MazeArtLedger)', () => {
  it('queues all four layers of a new maze, and is ready once they have loaded', () => {
    const ledger = new MazeArtLedger();
    const textures = textureManager();
    expect(ledger.state(FORGE)).toBe('loading'); // never asked for: not ready
    expect(ledger.layersToLoad(FORGE, FORGE_LAYERS, textures.isLoaded)).toEqual(FORGE_LAYERS);
    for (const layer of FORGE_LAYERS.slice(0, 3)) load(ledger, textures, layer.key);
    expect(ledger.state(FORGE)).toBe('loading');
    load(ledger, textures, FORGE_LAYERS[3]?.key ?? '');
    expect(ledger.state(FORGE)).toBe('ready');
  });

  it('tries a failed maze again the next time it is asked for (the Forge bug, 2026-12-22)', () => {
    // The dev server stopped while the game was open. The Forge's layers, requested during maze 4,
    // were refused, and the Forge then drew its placeholder blocks for the rest of the session.
    const ledger = new MazeArtLedger();
    const textures = textureManager();
    ledger.layersToLoad(FORGE, FORGE_LAYERS, textures.isLoaded);
    for (const layer of FORGE_LAYERS) ledger.fileFailed(layer.key); // connection refused
    ledger.batchEnded(textures.isLoaded);
    expect(ledger.state(FORGE)).toBe('retry');
    expect(ledger.failedFiles(FORGE)).toEqual(FORGE_FILES);

    // The server is back. Entering the Forge asks for its art again: every layer is queued again.
    expect(ledger.layersToLoad(FORGE, FORGE_LAYERS, textures.isLoaded)).toEqual(FORGE_LAYERS);
    expect(ledger.state(FORGE)).toBe('loading');
    for (const layer of FORGE_LAYERS) load(ledger, textures, layer.key);
    expect(ledger.state(FORGE)).toBe('ready');
    expect(ledger.failedFiles(FORGE)).toEqual([]);
  });

  it('asks for maze layers with a 10 s time-out and none of Phaser\'s hidden retries', () => {
    // Phaser's loader has no time-out by default, so a request that never answered left "Loading…"
    // up for ever. It also retries a failed file 5 times, each with its own time-out: a hung layer
    // would then take about a minute to fail. One request of at most 10 s is one try.
    expect(MAZE_LAYER_XHR).toEqual({ responseType: 'blob', timeout: 10_000, maxRetries: 0 });
    expect(MAZE_ART_TRIES).toBe(2);
  });

  it('gives up after two failed tries in a row (a hung server can\'t keep a maze waiting)', () => {
    const ledger = new MazeArtLedger();
    const textures = textureManager();
    const [albedo, ...others] = FORGE_LAYERS;
    if (!albedo) throw new Error('no layers');

    // Try 1: the server never answers. After 10 s the loader's time-out fails every layer.
    ledger.layersToLoad(FORGE, FORGE_LAYERS, textures.isLoaded);
    for (const layer of FORGE_LAYERS) ledger.fileFailed(layer.key);
    expect(ledger.state(FORGE)).toBe('retry'); // MazeScene asks again: "Loading…" stays up

    // Try 2: three layers arrive, the albedo times out again. Two failed tries in a row: give up.
    expect(ledger.layersToLoad(FORGE, FORGE_LAYERS, textures.isLoaded)).toEqual(FORGE_LAYERS);
    for (const layer of others) load(ledger, textures, layer.key);
    ledger.fileFailed(albedo.key);
    expect(ledger.state(FORGE)).toBe('failed'); // the placeholder blocks and the dev warning
    expect(ledger.failedFiles(FORGE)).toEqual([albedo.file]); // the last try's failures

    // Given up is not for ever: asked for again (the next run), it gets a fresh try.
    expect(ledger.layersToLoad(FORGE, FORGE_LAYERS, textures.isLoaded)).toEqual([albedo]);
    load(ledger, textures, albedo.key);
    expect(ledger.state(FORGE)).toBe('ready');
  });

  it('ends a try only once every layer in it has loaded or failed', () => {
    const ledger = new MazeArtLedger();
    const textures = textureManager();
    const [albedo, ...others] = FORGE_LAYERS;
    if (!albedo) throw new Error('no layers');
    ledger.layersToLoad(FORGE, FORGE_LAYERS, textures.isLoaded);
    ledger.fileFailed(albedo.key);
    expect(ledger.state(FORGE)).toBe('loading'); // the others are still on their way
    for (const layer of others) load(ledger, textures, layer.key);
    expect(ledger.state(FORGE)).toBe('retry'); // one layer is enough to fail the try
    expect(ledger.failedFiles(FORGE)).toEqual([albedo.file]);
  });

  it('retries only the layers that are still missing', () => {
    const ledger = new MazeArtLedger();
    const textures = textureManager();
    const [albedo, ...others] = FORGE_LAYERS;
    if (!albedo) throw new Error('no layers');
    ledger.layersToLoad(FORGE, FORGE_LAYERS, textures.isLoaded);
    ledger.fileFailed(albedo.key);
    for (const layer of others) load(ledger, textures, layer.key);
    ledger.batchEnded(textures.isLoaded);
    expect(ledger.state(FORGE)).toBe('retry');
    expect(ledger.failedFiles(FORGE)).toEqual([albedo.file]);
    expect(ledger.layersToLoad(FORGE, FORGE_LAYERS, textures.isLoaded)).toEqual([albedo]);
  });

  it('fails a layer that downloaded but never became a texture (a decode error fires no event)', () => {
    const ledger = new MazeArtLedger();
    const textures = textureManager();
    ledger.layersToLoad(FORGE, FORGE_LAYERS, textures.isLoaded);
    for (const layer of FORGE_LAYERS.slice(0, 3)) load(ledger, textures, layer.key);
    ledger.batchEnded(textures.isLoaded); // the fourth layer: no FILE_COMPLETE, no FILE_LOAD_ERROR
    expect(ledger.state(FORGE)).toBe('retry');
    expect(ledger.failedFiles(FORGE)).toEqual([FORGE_LAYERS[3]?.file]);
  });

  it('never queues a maze twice while it is loading, or once it is ready', () => {
    const ledger = new MazeArtLedger();
    const textures = textureManager();
    ledger.layersToLoad(FORGE, FORGE_LAYERS, textures.isLoaded);
    expect(ledger.layersToLoad(FORGE, FORGE_LAYERS, textures.isLoaded)).toEqual([]); // loading
    for (const layer of FORGE_LAYERS) load(ledger, textures, layer.key);
    expect(ledger.layersToLoad(FORGE, FORGE_LAYERS, textures.isLoaded)).toEqual([]); // ready
    expect(ledger.state(FORGE)).toBe('ready');
  });

  it('is ready at once when every layer is already a texture', () => {
    const ledger = new MazeArtLedger();
    const textures = textureManager();
    for (const layer of FORGE_LAYERS) textures.keys.add(layer.key);
    expect(ledger.layersToLoad(FORGE, FORGE_LAYERS, textures.isLoaded)).toEqual([]);
    expect(ledger.state(FORGE)).toBe('ready');
  });

  it("keeps mazes apart: one maze's failure or sounds don't touch another", () => {
    const ledger = new MazeArtLedger();
    const textures = textureManager();
    const kobold = mazeImages('kobold-mines');
    ledger.layersToLoad('kobold-mines', kobold, textures.isLoaded);
    ledger.layersToLoad(FORGE, FORGE_LAYERS, textures.isLoaded);
    for (const layer of kobold) load(ledger, textures, layer.key);
    ledger.fileLoaded('music:forge'); // a sound: not a maze layer
    for (const layer of FORGE_LAYERS) ledger.fileFailed(layer.key);
    ledger.batchEnded(textures.isLoaded);
    expect(ledger.state('kobold-mines')).toBe('ready');
    expect(ledger.failedFiles('kobold-mines')).toEqual([]);
    expect(ledger.state(FORGE)).toBe('retry');
  });
});
