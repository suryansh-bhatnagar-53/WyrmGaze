/**
 * The game's save while it runs: read once at start-up (main.ts), changed through update(), and
 * written back after every change. Listeners hear each change (the audio follows the volume
 * settings at once). The rules for what a save holds are core/save.ts's.
 *
 * No Phaser here, so it is unit-tested with memorySaveStorage().
 */
import { readSave, withSettings, writeSave, type SaveData, type Settings } from '../../core/save';
import type { SaveStorage } from './saveStorage';

export type SaveListener = (save: SaveData, before: SaveData) => void;

export class SaveStore {
  private save: SaveData;
  private readonly listeners = new Set<SaveListener>();
  /** True when nothing was stored when the game started: the first visit in this browser. */
  readonly firstLaunch: boolean;
  /** What was wrong with the stored save, if anything (for the dev console). */
  readonly problems: readonly string[];
  private writesWork = true;

  constructor(private readonly storage: SaveStorage) {
    const text = storage.read();
    this.firstLaunch = text === null;
    const { save, problems } = readSave(text);
    this.save = save;
    this.problems = problems;
  }

  get current(): SaveData {
    return this.save;
  }

  get settings(): Settings {
    return this.save.settings;
  }

  /** False once the browser has refused to keep the save (the game still runs; nothing is kept). */
  get saving(): boolean {
    return this.writesWork;
  }

  /** Changes the save (with one of core/save.ts's functions), writes it and tells the listeners. */
  update(change: (save: SaveData) => SaveData): void {
    const before = this.save;
    this.save = change(before);
    this.persist();
    for (const listener of this.listeners) listener(this.save, before);
  }

  /** Changes some settings (each checked and clamped by core/save.ts). */
  updateSettings(changes: Partial<Settings>): void {
    this.update((save) => withSettings(save, changes));
  }

  /** Writes the save as it is: the first visit is remembered from the moment the player has seen the disclaimer. */
  persist(): void {
    this.writesWork = this.storage.write(writeSave(this.save));
  }

  /** Calls `listener` after every change; returns a function that stops it. */
  onChange(listener: SaveListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

let theStore: SaveStore | null = null;

/** Called once, in main.ts, before the game starts. */
export function initSaves(storage: SaveStorage): SaveStore {
  theStore = new SaveStore(storage);
  return theStore;
}

/** The game's save store (initSaves() has run in main.ts). */
export function saves(): SaveStore {
  if (!theStore) throw new Error('initSaves() must run before the game starts (main.ts)');
  return theStore;
}
