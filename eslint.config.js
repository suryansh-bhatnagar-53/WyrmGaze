// ESLint "flat" config. Run with: npm run lint
import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
  globalIgnores(['dist/', 'coverage/', 'node_modules/', 'private/']),

  js.configs.recommended,

  // TypeScript rules that use type information (for example, they catch a
  // Promise that is never awaited).
  tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      globals: globals.browser,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },

  // Plain JavaScript files (like this one) are not in tsconfig.json, so they
  // get the basic rules only.
  {
    files: ['**/*.js'],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { globals: globals.node },
  },

  // Architecture guards for src/core/ (see CLAUDE.md, "Architecture rules").
  // core/ holds the game rules. It must stay plain, deterministic TypeScript
  // so it can be unit-tested and reused by the maze validator.
  {
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['phaser', 'phaser/*'],
              message: 'core/ must not import Phaser (architecture rule 1).',
            },
            {
              group: ['**/game', '**/game/**'],
              message: 'core/ must not import from game/ (architecture rule 1).',
            },
          ],
        },
      ],
      'no-restricted-properties': [
        'error',
        {
          object: 'Math',
          property: 'random',
          message: 'Use the seeded random generator in core/ (architecture rule 3).',
        },
        {
          object: 'Date',
          property: 'now',
          message: 'core/ runs on fixed ticks, not the wall clock (architecture rule 2).',
        },
      ],
      'no-restricted-globals': [
        'error',
        { name: 'window', message: 'core/ is plain TypeScript with no browser APIs (rule 1).' },
        { name: 'document', message: 'core/ is plain TypeScript with no browser APIs (rule 1).' },
        { name: 'localStorage', message: 'Saving goes through the storage adapter in game/ (rule 8).' },
        { name: 'performance', message: 'core/ runs on fixed ticks, not the wall clock (rule 2).' },
      ],
    },
  },
);
