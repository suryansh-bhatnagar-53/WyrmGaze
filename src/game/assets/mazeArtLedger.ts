/**
 * The state of each maze's four art layers while AssetScene loads them. Plain TypeScript with no
 * Phaser, so its rules are unit-tested (tests/game/mazeArtLedger.test.ts); AssetScene only feeds it
 * the loader's events.
 *
 * A maze's art is asked for in **tries**: one request per missing layer. A try ends once every
 * layer in it has loaded or failed. Then the maze is:
 * - 'ready': all four layers are textures;
 * - 'retry': the try failed, but fewer than MAZE_ART_TRIES in a row have: ask for it again;
 * - 'failed': the last MAZE_ART_TRIES tries in a row failed: MazeScene draws the placeholder blocks.
 * While a try is under way it is 'loading'.
 *
 * **A failed maze is tried again the next time it is asked for** (Decisions log, 2026-12-22).
 * Before, one failed attempt was final: the dev server stopped while the game was open, the
 * Obsidian Forge's layers (requested during maze 4) were refused, and the Forge kept drawing its
 * placeholder blocks for the rest of the session, without a word. Sounds were always retried;
 * art wasn't. Now the next prefetch, or entering the maze, queues its missing layers again, and a
 * maze waiting on screen asks again itself.
 *
 * **No try lasts for ever:** a layer that hasn't arrived after MAZE_ART_TIMEOUT_MS fails (Phaser's
 * own request time-out, MAZE_LAYER_XHR), so "Loading…" can't stay up waiting for a server that
 * never answers.
 */
import type { ImageFile } from './manifest';

/** How long one request for a maze layer may take before it fails (the whole download, ms). */
export const MAZE_ART_TIMEOUT_MS = 10_000;

/** A maze falls back to its placeholder blocks once this many tries in a row have failed. */
export const MAZE_ART_TRIES = 2;

/**
 * The loader settings for one maze layer (Phaser's `xhrSettings`). `timeout` is the browser's own
 * request time-out; a time-out fails the file like a refused request. `maxRetries: 0` turns off
 * Phaser's hidden retries: by default it tries a failed file 5 more times, each with its own
 * time-out, so a hung layer would take about a minute to fail. The ledger counts tries instead.
 * (`responseType` is the one Phaser's image loader uses anyway; the type requires it.)
 */
export const MAZE_LAYER_XHR = { responseType: 'blob', timeout: MAZE_ART_TIMEOUT_MS, maxRetries: 0 } as const;

export type MazeArtState = 'loading' | 'ready' | 'retry' | 'failed';

interface MazeArt {
  state: MazeArtState;
  /** Layers in the current try that haven't loaded or failed yet: texture key -> file path. */
  readonly pending: Map<string, string>;
  /** The files that failed in the latest try, for the dev warning. */
  failedFiles: string[];
  /** Tries in a row that have failed (back to 0 once the art is ready; a ready maze isn't tried again). */
  failedTries: number;
}

/** `isLoaded(key)`: is this texture in Phaser's texture manager? */
type IsLoaded = (key: string) => boolean;

export class MazeArtLedger {
  private readonly mazes = new Map<string, MazeArt>();

  /**
   * Starts a try: the layers to queue for a maze. None while a try is under way or once it is
   * ready; otherwise (never asked for, or failed last time) every layer that isn't a texture yet.
   */
  layersToLoad(mazeId: string, layers: readonly ImageFile[], isLoaded: IsLoaded): ImageFile[] {
    const known = this.mazes.get(mazeId);
    if (known && (known.state === 'loading' || known.state === 'ready')) return [];
    const missing = layers.filter((layer) => !isLoaded(layer.key));
    this.mazes.set(mazeId, {
      state: missing.length === 0 ? 'ready' : 'loading',
      pending: new Map(missing.map((layer) => [layer.key, layer.file])),
      failedFiles: [],
      failedTries: known?.failedTries ?? 0,
    });
    return missing;
  }

  /** The loader finished a file (any file: keys that aren't pending maze layers are ignored). */
  fileLoaded(key: string): void {
    for (const art of this.mazes.values()) {
      if (art.pending.delete(key)) this.settleIfDone(art);
    }
  }

  /** A file failed to download, or timed out. Its maze's try fails once all its layers are in. */
  fileFailed(key: string): void {
    for (const art of this.mazes.values()) {
      const file = art.pending.get(key);
      if (file === undefined) continue;
      art.pending.delete(key);
      art.failedFiles.push(file);
      this.settleIfDone(art);
    }
  }

  /**
   * A loader batch ended. A file that downloads but fails to *decode* fires neither Phaser's
   * FILE_COMPLETE nor FILE_LOAD_ERROR, so a layer still pending now that isn't a texture failed.
   */
  batchEnded(isLoaded: IsLoaded): void {
    for (const art of this.mazes.values()) {
      for (const [key, file] of art.pending) {
        if (!isLoaded(key)) art.failedFiles.push(file);
      }
      art.pending.clear();
      this.settleIfDone(art);
    }
  }

  /** A maze nobody has asked for yet counts as loading: AssetScene.prefetchMaze() asks. */
  state(mazeId: string): MazeArtState {
    return this.mazes.get(mazeId)?.state ?? 'loading';
  }

  /** The files that failed in a maze's latest try (empty unless it failed). */
  failedFiles(mazeId: string): readonly string[] {
    return this.mazes.get(mazeId)?.failedFiles ?? [];
  }

  /** Ends a try once none of its layers is still on its way. */
  private settleIfDone(art: MazeArt): void {
    if (art.state !== 'loading' || art.pending.size > 0) return;
    if (art.failedFiles.length === 0) {
      art.state = 'ready';
      art.failedTries = 0;
      return;
    }
    art.failedTries += 1;
    art.state = art.failedTries >= MAZE_ART_TRIES ? 'failed' : 'retry';
  }
}
