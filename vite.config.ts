// Imports here spell out file extensions and JSON attributes: Vite's future "native" config
// loader runs this file as plain Node code, which needs both (and warns without them).
import { defineConfig } from 'vitest/config';
import { firstLoadBudget, readDemoDefs, readMazeDefs, readPublicJson, shipOnly } from './scripts/publicFiles.js';
import type { MazeDef } from './src/core/maze';
import enemies from './src/data/enemies.json' with { type: 'json' };
import environments from './src/data/environments.json' with { type: 'json' };
import { AUDIO_LIST_FILE, bootFiles, mazeAssetInfo, readAudioList, shippedFiles } from './src/game/assets/manifest.ts';

/**
 * Everything before "Press any key" (Milestone 3B's budget, checked on every build since phase 7:
 * firstLoadBudget() in scripts/publicFiles.js), in bytes over the wire.
 */
const FIRST_LOAD_BUDGET_BYTES = 600_000;

/**
 * The files from public/ that ship: exactly what the game loads (src/game/assets/manifest.ts).
 * The maze and demo files are checked by the tests (tests/game/content.test.ts,
 * cardDemos.test.ts), so they are trusted here.
 */
function filesToShip(): string[] {
  const mazes = (readMazeDefs() as MazeDef[]).map((def) => mazeAssetInfo(def, environments, enemies));
  const demoIds = (readDemoDefs() as MazeDef[]).map((def) => def.id);
  return shippedFiles(mazes, readAudioList(readPublicJson(AUDIO_LIST_FILE)), demoIds);
}

export default defineConfig({
  // Relative asset paths, so the same build works at /WyrmGaze/ on GitHub Pages,
  // at the root of an itch.io page, and inside a future Android wrapper.
  base: './',

  build: {
    // Phaser alone is about 1.5 MB minified (about 420 kB gzipped), so Vite's
    // default 500 kB warning would fire on every build. The limit sits just
    // above Phaser + our code, so real growth still warns (raised from 1700 for the
    // intro, Milestone 5 phase 5: 1,703 kB). First load (everything before
    // "Press any key") is budgeted at 600 KB compressed (Milestone 3B).
    chunkSizeWarningLimit: 1750,
    // public/ holds more than the game loads (preview PNGs, the logo for Milestone 5),
    // so it is not copied whole: shipOnly() copies the manifest's files instead.
    copyPublicDir: false,
  },

  plugins: [shipOnly(filesToShip()), firstLoadBudget(bootFiles(), FIRST_LOAD_BUDGET_BYTES)],

  test: {
    include: ['tests/**/*.test.ts'],
    // core/ is plain TypeScript, so tests run in Node with no browser.
    environment: 'node',
  },
});
