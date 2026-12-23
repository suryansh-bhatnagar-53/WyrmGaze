import { describe, expect, it } from 'vitest';
import {
  BINDING_ROWS,
  DEFAULT_BINDINGS,
  assignKey,
  bindingsFromSave,
  bindingsToSave,
  canBind,
  clearKey,
  keyHint,
  keyLabel,
  menuMoveHint,
  problemIn,
  rowKeys,
  type BindingRow,
  type Bindings,
} from '../../src/game/input/bindings';

// Every name the tests use is a key; the real check (Phaser's key names) is in input/actions.ts.
const anyKey = (name: string): boolean => /^[A-Z0-9_]+$/.test(name);
const row = (id: string): BindingRow => {
  const found = BINDING_ROWS.find((candidate) => candidate.id === id);
  if (!found) throw new Error(id);
  return found;
};
const keysOf = (bindings: Bindings, id: string): readonly string[] => rowKeys(bindings, row(id));

describe('the default keys', () => {
  it('follow every rule, and save as nothing', () => {
    expect(problemIn(DEFAULT_BINDINGS)).toBeNull();
    expect(bindingsToSave(DEFAULT_BINDINGS)).toEqual({});
  });

  it('give every action a row, once', () => {
    const actions = BINDING_ROWS.flatMap((r) => r.actions);
    expect([...actions].sort()).toEqual(Object.keys(DEFAULT_BINDINGS).sort());
  });
});

describe('assignKey', () => {
  it('puts a free key in a slot', () => {
    const change = assignKey(DEFAULT_BINDINGS, 'replay', 1, 'T');
    expect(change.changed).toBe(true);
    expect(keysOf(change.bindings, 'replay')).toEqual(['R', 'T']);
    expect(change.message).toBeNull();
  });

  it('swaps a key another row uses: that row gets the old key', () => {
    const change = assignKey(DEFAULT_BINDINGS, 'moveUp', 1, 'M');
    expect(keysOf(change.bindings, 'moveUp')).toEqual(['UP', 'M']);
    expect(keysOf(change.bindings, 'mute')).toEqual(['W']);
    expect(change.message).toBe('Mute now uses W');
    expect(problemIn(change.bindings)).toBeNull();
  });

  it('into an empty slot, takes the key from the other row if it keeps one', () => {
    const change = assignKey(DEFAULT_BINDINGS, 'replay', 1, 'W');
    expect(keysOf(change.bindings, 'replay')).toEqual(['R', 'W']);
    expect(keysOf(change.bindings, 'moveUp')).toEqual(['UP']);
    expect(change.message).toBe('W moved from Move up');
  });

  it("won't take another row's only key into an empty slot", () => {
    const change = assignKey(DEFAULT_BINDINGS, 'replay', 1, 'M');
    expect(change.changed).toBe(false);
    expect(change.bindings).toBe(DEFAULT_BINDINGS);
    expect(change.message).toBe("M is Mute's only key");
  });

  it('swaps the two keys of one row', () => {
    const change = assignKey(DEFAULT_BINDINGS, 'moveUp', 0, 'W');
    expect(keysOf(change.bindings, 'moveUp')).toEqual(['W', 'UP']);
  });

  it('keeps Enter and Esc where they are', () => {
    expect(assignKey(DEFAULT_BINDINGS, 'confirm', 0, 'K').message).toBe('Enter always does Confirm');
    expect(assignKey(DEFAULT_BINDINGS, 'pauseBack', 0, 'P').message).toBe('Esc always does Pause / back');
    expect(assignKey(DEFAULT_BINDINGS, 'skip', 0, 'ENTER').message).toBe('Enter is kept for Confirm');
    expect(assignKey(DEFAULT_BINDINGS, 'skip', 0, 'ESC').message).toBe('Esc is kept for Pause / back');
    expect(assignKey(DEFAULT_BINDINGS, 'skip', 0, 'ESC').changed).toBe(false);
  });

  it('lets Confirm and Pause / back have a second key, shared by pause and back', () => {
    const change = assignKey(DEFAULT_BINDINGS, 'pauseBack', 1, 'P');
    expect(change.bindings.pause).toEqual(['ESC', 'P']);
    expect(change.bindings.back).toEqual(['ESC', 'P']);
    expect(problemIn(change.bindings)).toBeNull();
  });

  it("refuses the browser's own keys and Backspace", () => {
    for (const key of ['F5', 'F11', 'F12', 'TAB', 'BACKSPACE']) {
      expect(canBind(key)).toBe(false);
      expect(assignKey(DEFAULT_BINDINGS, 'skip', 0, key).changed).toBe(false);
    }
    expect(canBind('F1')).toBe(true);
  });

  it('pressing the key a slot already has changes nothing', () => {
    expect(assignKey(DEFAULT_BINDINGS, 'mute', 0, 'M')).toEqual({ bindings: DEFAULT_BINDINGS, changed: false, message: null });
  });

  it('never breaks the rules, whatever is pressed where', () => {
    const keys = ['UP', 'W', 'M', 'R', 'SPACE', 'ENTER', 'ESC', 'K', 'P', 'DOWN'];
    let bindings: Bindings = DEFAULT_BINDINGS;
    let n = 0;
    for (const r of BINDING_ROWS) {
      for (const key of keys) {
        bindings = assignKey(bindings, r.id, n % 2, key).bindings;
        n += 1;
        expect(problemIn(bindings), `${r.id} ${key}`).toBeNull();
      }
    }
  });
});

describe('clearKey', () => {
  it('removes a second key', () => {
    expect(keysOf(clearKey(DEFAULT_BINDINGS, 'moveUp', 1).bindings, 'moveUp')).toEqual(['UP']);
    expect(keysOf(clearKey(DEFAULT_BINDINGS, 'moveUp', 0).bindings, 'moveUp')).toEqual(['W']);
  });

  it("won't leave a row with no key, or remove Enter or Esc", () => {
    expect(clearKey(DEFAULT_BINDINGS, 'mute', 0).message).toBe('Mute needs a key');
    expect(clearKey(DEFAULT_BINDINGS, 'confirm', 0).message).toBe('Enter always does Confirm');
    expect(clearKey(DEFAULT_BINDINGS, 'mute', 1).changed).toBe(false);
  });
});

describe('saving the keys', () => {
  it('saves only the changes, and reads them back', () => {
    const changed = assignKey(DEFAULT_BINDINGS, 'moveUp', 1, 'M').bindings;
    const saved = bindingsToSave(changed);
    expect(saved).toEqual({ moveUp: ['UP', 'M'], mute: ['W'] });
    expect(bindingsFromSave(saved, anyKey)).toEqual(changed);
  });

  it('goes back to every default when a saved change breaks a rule', () => {
    expect(bindingsFromSave({ mute: ['W'] }, anyKey)).toBe(DEFAULT_BINDINGS); // W in two rows
    expect(bindingsFromSave({ confirm: ['K'] }, anyKey)).toBe(DEFAULT_BINDINGS); // Enter moved
    expect(bindingsFromSave({ pause: ['ESC', 'P'] }, anyKey)).toBe(DEFAULT_BINDINGS); // pause and back apart
    expect(bindingsFromSave({ mute: ['NOT A KEY'] }, anyKey)).toBe(DEFAULT_BINDINGS);
    expect(bindingsFromSave({ mute: ['K', 'L', 'N'] }, anyKey)).toBe(DEFAULT_BINDINGS); // three keys
    expect(bindingsFromSave({ mute: [] }, anyKey)).toBe(DEFAULT_BINDINGS);
    expect(bindingsFromSave({ mute: ['F5'] }, anyKey)).toBe(DEFAULT_BINDINGS);
  });

  it('ignores a saved action the game no longer has', () => {
    expect(bindingsFromSave({ jump: ['J'] }, anyKey)).toEqual(DEFAULT_BINDINGS);
  });
});

describe('key names on screen', () => {
  it('reads like the keyboard', () => {
    expect(keyLabel('UP')).toBe('Up');
    expect(keyLabel('W')).toBe('W');
    expect(keyLabel('ENTER')).toBe('Enter');
    expect(keyLabel('ESC')).toBe('Esc');
    expect(keyLabel('SPACE')).toBe('Space');
    expect(keyLabel('PAGE_DOWN')).toBe('Page Down');
    expect(keyLabel('TAB')).toBe('Tab');
    expect(keyLabel('F10')).toBe('F10');
    expect(keyLabel('ZERO')).toBe('0');
    expect(keyLabel('NUMPAD_SEVEN')).toBe('Num 7');
    expect(keyLabel('COMMA')).toBe(',');
    expect(keyLabel('NUMPAD_ADD')).toBe('Num +');
  });

  it('builds the hints from the keys in use', () => {
    expect(keyHint(DEFAULT_BINDINGS, 'replay')).toBe('R');
    expect(keyHint(DEFAULT_BINDINGS, 'skip')).toBe('Space');
    expect(menuMoveHint(DEFAULT_BINDINGS)).toBe('Arrows/WASD');
    const rebound = assignKey(assignKey(DEFAULT_BINDINGS, 'moveUp', 0, 'I').bindings, 'moveDown', 0, 'K').bindings;
    expect(menuMoveHint(rebound)).toBe('I/K');
    expect(keyHint(assignKey(DEFAULT_BINDINGS, 'replay', 0, 'T').bindings, 'replay')).toBe('T');
  });
});
