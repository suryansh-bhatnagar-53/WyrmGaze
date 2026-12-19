import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative asset paths, so the same build works at /WyrmGaze/ on GitHub Pages,
  // at the root of an itch.io page, and inside a future Android wrapper.
  base: './',

  build: {
    // Phaser alone is about 1.5 MB minified (about 420 kB gzipped), so Vite's
    // default 500 kB warning would fire on every build. The limit sits just
    // above Phaser + our code, so real growth still warns. First-load time
    // (target: under 3 s) is measured in Milestone 5.
    chunkSizeWarningLimit: 1700,
  },

  test: {
    include: ['tests/**/*.test.ts'],
    // core/ is plain TypeScript, so tests run in Node with no browser.
    environment: 'node',
  },
});
