// Types for publicFiles.js (plain JavaScript, because the project has no Node type definitions).
import type { Plugin } from 'vite';

/** True if public/<path> exists. */
export function publicFileExists(path: string): boolean;

/** The bytes of public/<path>. */
export function readPublicBytes(path: string): Uint8Array;

/** zlib-inflates bytes (a PNG's pixel data, for the art tests' PNG reader). */
export function inflateBytes(bytes: Uint8Array): Uint8Array;

/** How many bytes `bytes` take gzipped (as a web server compresses text files: the first-load guard). */
export function gzippedSize(bytes: Uint8Array): number;

/** public/<path>, parsed as JSON. Check its shape before trusting it. */
export function readPublicJson(path: string): unknown;

/** A text file from the repo root, e.g. 'index.html'. */
export function readProjectText(path: string): string;

/** Every file under a repo folder (e.g. 'src/game') ending with one of `endings`: repo-relative, forward slashes, sorted. */
export function listProjectFiles(dir: string, endings: readonly string[]): string[];

/** Every maze file in src/data/mazes/, parsed, sorted by file name. Check its shape before trusting it. */
export function readMazeDefs(): unknown[];

/** Every demo maze file in src/data/demos/, parsed, sorted by file name. Check its shape before trusting it. */
export function readDemoDefs(): unknown[];

/**
 * For `vite build` only: prints the first load (index.html and the code gzipped, plus these boot
 * files from public/) and stops the build above `limitBytes`.
 */
export function firstLoadBudget(bootFiles: readonly string[], limitBytes: number): Plugin;

/** For `vite build` only: copies exactly these files (paths inside public/) into the output folder. */
export function shipOnly(files: readonly string[]): Plugin;
