// Reading the project's files from Node: used by vite.config.ts (the build) and by the tests.
//
// Plain JavaScript on purpose: the project has no Node type definitions (@types/node), so
// TypeScript files can't use node:fs directly. publicFiles.d.ts describes these functions
// for TypeScript, and src/game/assets/manifest.ts decides *which* files matter.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync, inflateSync } from 'node:zlib';

/** The repo root (this file lives in scripts/). */
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = join(ROOT, 'public');

/** True if public/<path> exists. */
export function publicFileExists(path) {
  return existsSync(join(PUBLIC_DIR, path));
}

/** The bytes of public/<path>. */
export function readPublicBytes(path) {
  return new Uint8Array(readFileSync(join(PUBLIC_DIR, path)));
}

/** zlib-inflates bytes (a PNG's pixel data, for the art tests' PNG reader, tests/game/pngPixels.ts). */
export function inflateBytes(bytes) {
  return new Uint8Array(inflateSync(bytes));
}

/** How many bytes `bytes` take gzipped (as a web server compresses text files: the first-load guard). */
export function gzippedSize(bytes) {
  return gzipSync(bytes).length;
}

/** public/<path>, parsed as JSON. */
export function readPublicJson(path) {
  return JSON.parse(readFileSync(join(PUBLIC_DIR, path), 'utf8'));
}

/** A text file from the repo root, e.g. 'index.html'. */
export function readProjectText(path) {
  return readFileSync(join(ROOT, path), 'utf8');
}

/**
 * Every file under a repo folder (e.g. 'src/game') whose name ends with one of `endings`, as
 * repo-relative paths with forward slashes, sorted. For the test that reads the game's own source.
 */
export function listProjectFiles(dir, endings) {
  const found = [];
  const walk = (relative) => {
    for (const entry of readdirSync(join(ROOT, relative), { withFileTypes: true })) {
      const path = `${relative}/${entry.name}`;
      if (entry.isDirectory()) walk(path);
      else if (endings.some((ending) => entry.name.endsWith(ending))) found.push(path);
    }
  };
  walk(dir);
  return found.sort();
}

/** Every maze file in src/data/mazes/, parsed, sorted by file name. */
export function readMazeDefs() {
  return readJsonFolder(join(ROOT, 'src', 'data', 'mazes'));
}

/** Every demo maze file in src/data/demos/ (the cards' demos), parsed, sorted by file name. */
export function readDemoDefs() {
  return readJsonFolder(join(ROOT, 'src', 'data', 'demos'));
}

function readJsonFolder(dir) {
  return readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) => JSON.parse(readFileSync(join(dir, name), 'utf8')));
}

/**
 * A Vite plugin for `vite build` only: the first load's size, checked on every build (Milestone 5,
 * phase 7). Everything before "Press any key": what the build writes for the page (index.html and
 * the code, gzipped, as GitHub Pages serves them) plus BootScene's files (`bootFiles`, paths inside
 * public/: PNGs as they are, text gzipped). Prints the total, and stops the build above
 * `limitBytes`. Each file counts once (a browser with its cache on fetches the atlases' shared
 * frame lists once; with the cache off, DevTools shows a few twice).
 */
export function firstLoadBudget(bootFiles, limitBytes) {
  let publicDir = PUBLIC_DIR;
  return {
    name: 'wyrmgaze-first-load-budget',
    apply: 'build',
    configResolved(config) {
      publicDir = config.publicDir;
    },
    writeBundle(_options, bundle) {
      let page = 0;
      for (const item of Object.values(bundle)) {
        if (!/\.(js|css|html)$/.test(item.fileName)) continue;
        page += gzipSync(item.type === 'chunk' ? item.code : item.source).length;
      }
      let boot = 0;
      for (const file of bootFiles) {
        const bytes = readFileSync(join(publicDir, file));
        boot += file.endsWith('.png') ? bytes.length : gzipSync(bytes).length;
      }
      const kb = (bytes) => (bytes / 1000).toFixed(1);
      const total = page + boot;
      console.log(`first load: ${kb(total)} KB of ${kb(limitBytes)} KB (the page and code ${kb(page)} KB, boot files ${kb(boot)} KB)`);
      if (total > limitBytes) throw new Error(`The first load is ${kb(total)} KB, over its ${kb(limitBytes)} KB budget.`);
    },
  };
}

/**
 * A Vite plugin for `vite build` only: copies exactly `files` (paths inside public/) into the
 * output folder. Used with build.copyPublicDir = false, so nothing else from public/ ships
 * (no preview PNGs, no unused art such as the still logo, no .gitkeep). A missing file stops the build.
 */
export function shipOnly(files) {
  let publicDir = PUBLIC_DIR;
  return {
    name: 'wyrmgaze-ship-only',
    apply: 'build',
    configResolved(config) {
      publicDir = config.publicDir;
    },
    writeBundle(options) {
      const outDir = options.dir;
      if (!outDir) throw new Error('shipOnly: the build has no output folder');
      for (const file of files) {
        const target = join(outDir, file);
        mkdirSync(dirname(target), { recursive: true });
        copyFileSync(join(publicDir, file), target);
      }
    },
  };
}
