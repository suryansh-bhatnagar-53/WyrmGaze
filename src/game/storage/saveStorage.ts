/**
 * Where the save is kept: a small platform adapter (architecture rule 8). The browser keeps it in
 * localStorage; an Android build (later) can keep it its own way behind the same two calls.
 *
 * No Phaser here, so the store is unit-tested with the in-memory version.
 */

/** Read the stored save as text (null: none yet); write it, true if it was kept. */
export interface SaveStorage {
  read(): string | null;
  write(text: string): boolean;
}

/** The localStorage key: one entry holds the whole save. */
export const SAVE_KEY = 'wyrmgaze.save';

/**
 * The browser's localStorage. Any of its calls can throw (storage turned off, a private window in
 * some browsers, the quota full): then nothing is read, and a write reports false, so the game
 * still runs, only without keeping anything.
 */
export function browserSaveStorage(key = SAVE_KEY): SaveStorage {
  return {
    read(): string | null {
      try {
        return window.localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    write(text: string): boolean {
      try {
        window.localStorage.setItem(key, text);
        return true;
      } catch {
        return false;
      }
    },
  };
}

/** Kept in memory only: for the tests, and anywhere storage isn't wanted. */
export function memorySaveStorage(initial: string | null = null): SaveStorage & { readonly stored: () => string | null } {
  let text = initial;
  return {
    read: () => text,
    write: (next: string) => {
      text = next;
      return true;
    },
    stored: () => text,
  };
}
