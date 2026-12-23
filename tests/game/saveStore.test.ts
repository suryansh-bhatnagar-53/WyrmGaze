/**
 * The save store (game/storage/saveStore.ts) on in-memory storage: it reads once, writes after every
 * change, remembers the first visit, and keeps running when the browser won't keep anything.
 */
import { describe, expect, it } from 'vitest';
import { markIntroSeen, newSave, readSave, startNewGame, writeSave } from '../../src/core/save';
import { memorySaveStorage, type SaveStorage } from '../../src/game/storage/saveStorage';
import { SaveStore } from '../../src/game/storage/saveStore';

describe('the save store', () => {
  it('knows a first visit (nothing stored), and writes nothing until there is something to keep', () => {
    const storage = memorySaveStorage();
    const store = new SaveStore(storage);
    expect(store.firstLaunch).toBe(true);
    expect(store.current).toEqual(newSave());
    expect(storage.stored()).toBeNull();
    // Leaving the disclaimer on a first visit: remembered from now on.
    store.persist();
    expect(new SaveStore(storage).firstLaunch).toBe(false);
  });

  it('writes after every change, so the next visit reads the same save', () => {
    const storage = memorySaveStorage();
    const store = new SaveStore(storage);
    store.update(startNewGame);
    store.update(markIntroSeen);
    store.updateSettings({ muted: true, musicVolume: 0.25 });
    const next = new SaveStore(storage);
    expect(next.firstLaunch).toBe(false);
    expect(next.current).toEqual(store.current);
    expect(next.settings).toMatchObject({ muted: true, musicVolume: 0.25 });
  });

  it('tells listeners about each change, with the save before it, until they stop listening', () => {
    const store = new SaveStore(memorySaveStorage());
    const heard: string[] = [];
    const stop = store.onChange((save, before) => heard.push(`${before.settings.masterVolume}->${save.settings.masterVolume}`));
    store.updateSettings({ masterVolume: 0.5 });
    store.updateSettings({ masterVolume: 2 }); // clamped to 1
    stop();
    store.updateSettings({ masterVolume: 0.1 });
    expect(heard).toEqual(['1->0.5', '0.5->1']);
  });

  it('reads a broken save as a new one, and keeps what was wrong for the dev console', () => {
    const store = new SaveStore(memorySaveStorage('{broken'));
    expect(store.firstLaunch).toBe(false);
    expect(store.current).toEqual(newSave());
    expect(store.problems).toEqual(['the save is not valid JSON: starting a new one']);
  });

  it('keeps running when the browser refuses to keep anything', () => {
    const refusing: SaveStorage = { read: () => null, write: () => false };
    const store = new SaveStore(refusing);
    expect(store.saving).toBe(true);
    store.updateSettings({ reduceFlashes: true });
    expect(store.saving).toBe(false);
    // The change still holds for this visit.
    expect(store.settings.reduceFlashes).toBe(true);
  });

  it('stores the save as core/save.ts writes it', () => {
    const storage = memorySaveStorage();
    const store = new SaveStore(storage);
    store.update(startNewGame);
    expect(storage.stored()).toBe(writeSave(store.current));
    expect(readSave(storage.stored()).save).toEqual(store.current);
  });
});
