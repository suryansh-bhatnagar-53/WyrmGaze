/**
 * Which keys do what, and the rules for changing them (Options → Controls; Milestone 5, D12). Keys
 * are Phaser's key names ('UP', 'W', 'ENTER', …); input/actions.ts turns them into key codes and
 * looks the bindings up at every key press, so a change applies at once, on every screen.
 *
 * No Phaser here, so the rules are unit-tested (tests/game/bindings.test.ts).
 */
import { KEYS_PER_ACTION } from '../../core/save';

/**
 * Everything the player can ask for. Scenes listen for actions, never for raw keys, so rebinding
 * (and touch controls later) only change the bindings. "move" is four actions, one per direction.
 */
export type Action =
  | 'moveUp'
  | 'moveDown'
  | 'moveLeft'
  | 'moveRight'
  | 'confirm'
  | 'back'
  | 'pause'
  | 'replay'
  | 'mute'
  | 'skip';

export type Bindings = Readonly<Record<Action, readonly string[]>>;

/** Each action's keys before the player changes anything: an arrow key and a letter for moving. */
export const DEFAULT_BINDINGS: Bindings = {
  moveUp: ['UP', 'W'],
  moveDown: ['DOWN', 'S'],
  moveLeft: ['LEFT', 'A'],
  moveRight: ['RIGHT', 'D'],
  confirm: ['ENTER'],
  back: ['ESC'],
  pause: ['ESC'],
  replay: ['R'],
  mute: ['M'],
  skip: ['SPACE'],
};

const ACTIONS = Object.keys(DEFAULT_BINDINGS) as Action[];

/**
 * Keys that never move: Enter always confirms and Esc always goes back (and pauses), on every
 * screen, so nobody can rebind themselves out of the menus. Each is the first key of its action; the
 * second key can be anything free.
 */
export const FIXED_KEYS: Readonly<Partial<Record<Action, string>>> = { confirm: 'ENTER', back: 'ESC', pause: 'ESC' };

/**
 * Keys the Controls page won't take: the browser's own (F5 reloads, F11 is full screen, F12 the
 * developer tools, Tab moves the focus off the game), Print Screen and Caps Lock (some systems send
 * no key-up for them), and Backspace, which clears a slot while a key is being chosen.
 */
const UNBINDABLE_KEYS: ReadonlySet<string> = new Set(['F5', 'F11', 'F12', 'TAB', 'PRINT_SCREEN', 'CAPS_LOCK', 'BACKSPACE']);

/** Whether a key may be given to an action. */
export function canBind(name: string): boolean {
  return !UNBINDABLE_KEYS.has(name);
}

/** One row of the Controls page: one or more actions that always share their keys. */
export interface BindingRow {
  readonly id: string;
  readonly label: string;
  readonly actions: readonly [Action, ...Action[]];
}

/**
 * The Controls page, top to bottom. Pause and back share a row, as Esc does both by default: the
 * key that pauses a maze is the one that goes back in a menu.
 */
export const BINDING_ROWS: readonly BindingRow[] = [
  { id: 'moveUp', label: 'Move up', actions: ['moveUp'] },
  { id: 'moveDown', label: 'Move down', actions: ['moveDown'] },
  { id: 'moveLeft', label: 'Move left', actions: ['moveLeft'] },
  { id: 'moveRight', label: 'Move right', actions: ['moveRight'] },
  { id: 'confirm', label: 'Confirm', actions: ['confirm'] },
  { id: 'pauseBack', label: 'Pause / back', actions: ['pause', 'back'] },
  { id: 'replay', label: 'Replay demo', actions: ['replay'] },
  { id: 'mute', label: 'Mute', actions: ['mute'] },
  { id: 'skip', label: 'Skip', actions: ['skip'] },
];

/** A row's keys (its actions all have the same ones). */
export function rowKeys(bindings: Bindings, row: BindingRow): readonly string[] {
  return bindings[row.actions[0]];
}

/** The row's key that can't be changed (Enter for Confirm, Esc for Pause / back), or null. */
export function fixedKeyOf(row: BindingRow): string | null {
  return FIXED_KEYS[row.actions[0]] ?? null;
}

/** Why the row's first key can't be changed ("Enter always does Confirm"), or null for a row without a fixed key. */
export function fixedKeyMessage(row: BindingRow): string | null {
  const fixed = fixedKeyOf(row);
  return fixed === null ? null : `${keyLabel(fixed)} always does ${row.label}`;
}

/**
 * The bindings to play with: the defaults, with the player's saved changes. `isKey` says whether a
 * name is a key Phaser knows. A saved change that doesn't follow the rules (an unknown key, too many
 * keys, Enter or Esc moved, a key in two rows, pause and back apart) can only come from a damaged or
 * hand-edited save, so then every key goes back to its default.
 */
export function bindingsFromSave(saved: Readonly<Record<string, readonly string[]>>, isKey: (name: string) => boolean): Bindings {
  const bindings = { ...DEFAULT_BINDINGS };
  for (const action of ACTIONS) {
    const keys = saved[action];
    if (keys === undefined) continue;
    const fixed = FIXED_KEYS[action];
    const ok =
      keys.length >= 1 &&
      keys.length <= KEYS_PER_ACTION &&
      new Set(keys).size === keys.length &&
      keys.every((key) => isKey(key) && canBind(key)) &&
      (fixed === undefined || keys[0] === fixed);
    if (!ok) return DEFAULT_BINDINGS;
    bindings[action] = [...keys];
  }
  return problemIn(bindings) === null ? bindings : DEFAULT_BINDINGS;
}

/** What a set of bindings breaks, or null: every row has a key, no key is in two rows, shared actions agree. */
export function problemIn(bindings: Bindings): string | null {
  const owner = new Map<string, string>();
  for (const row of BINDING_ROWS) {
    const keys = rowKeys(bindings, row);
    if (keys.length === 0) return `${row.label} has no key`;
    for (const action of row.actions) {
      if (bindings[action].join() !== keys.join()) return `${row.label}: its actions' keys differ`;
    }
    for (const key of keys) {
      const other = owner.get(key);
      if (other !== undefined) return `${keyLabel(key)} is in ${other} and ${row.label}`;
      owner.set(key, row.label);
    }
  }
  return null;
}

/** What to save: only the actions whose keys differ from the defaults (so a new default reaches old saves). */
export function bindingsToSave(bindings: Bindings): Record<string, string[]> {
  const saved: Record<string, string[]> = {};
  for (const action of ACTIONS) {
    if (bindings[action].join() !== DEFAULT_BINDINGS[action].join()) saved[action] = [...bindings[action]];
  }
  return saved;
}

/** A change and what to tell the player about it (null: nothing worth saying). */
export interface BindingChange {
  readonly bindings: Bindings;
  /** True when the bindings changed. */
  readonly changed: boolean;
  readonly message: string | null;
}

/**
 * Puts `key` in a row's slot (0 or 1). A key already used by another row swaps over: that row gets
 * this slot's old key. If this slot was empty, the other row just loses the key, unless it is that
 * row's only key (every row keeps at least one). Enter and Esc stay where they are.
 */
export function assignKey(bindings: Bindings, rowId: string, slot: number, key: string): BindingChange {
  const row = findRow(rowId);
  const unchanged = (message: string | null): BindingChange => ({ bindings, changed: false, message });
  if (!canBind(key)) return unchanged(`${keyLabel(key)} can't be used`);
  if (fixedKeyOf(row) !== null && slot === 0) return unchanged(fixedKeyMessage(row));
  const fixedOwner = BINDING_ROWS.find((candidate) => fixedKeyOf(candidate) === key);
  if (fixedOwner) return unchanged(fixedOwner === row ? null : `${keyLabel(key)} is kept for ${fixedOwner.label}`);

  const keys = [...rowKeys(bindings, row)];
  const old = keys[slot];
  if (old === key) return unchanged(null);
  if (keys.includes(key)) {
    // Already this row's other key: the two swap places (into an empty slot, nothing changes).
    if (old === undefined) return unchanged(null);
    keys[keys.indexOf(key)] = old;
    keys[slot] = key;
    return { bindings: withRowKeys(bindings, row, keys), changed: true, message: null };
  }

  const otherRow = BINDING_ROWS.find((candidate) => candidate !== row && rowKeys(bindings, candidate).includes(key));
  let next = bindings;
  let message: string | null = null;
  if (otherRow) {
    const otherKeys = rowKeys(bindings, otherRow).filter((k) => k !== key || old !== undefined).map((k) => (k === key ? (old ?? k) : k));
    if (otherKeys.length === 0) return unchanged(`${keyLabel(key)} is ${otherRow.label}'s only key`);
    next = withRowKeys(next, otherRow, otherKeys);
    message = old === undefined ? `${keyLabel(key)} moved from ${otherRow.label}` : `${otherRow.label} now uses ${keyLabel(old)}`;
  }
  if (slot < keys.length) keys[slot] = key;
  else keys.push(key);
  return { bindings: withRowKeys(next, row, keys), changed: true, message };
}

/** Removes the key in a row's slot, if the row keeps another key (and it isn't Enter or Esc). */
export function clearKey(bindings: Bindings, rowId: string, slot: number): BindingChange {
  const row = findRow(rowId);
  const keys = rowKeys(bindings, row);
  const key = keys[slot];
  if (key === undefined) return { bindings, changed: false, message: null };
  if (key === fixedKeyOf(row)) return { bindings, changed: false, message: fixedKeyMessage(row) };
  if (keys.length === 1) return { bindings, changed: false, message: `${row.label} needs a key` };
  return { bindings: withRowKeys(bindings, row, keys.filter((k) => k !== key)), changed: true, message: null };
}

/**
 * A key's name as the player reads it, in characters the fonts have ('UP' → 'Up', 'ZERO' → '0',
 * 'PAGE_DOWN' → 'Page Down', 'COMMA' → ',').
 */
export function keyLabel(name: string): string {
  const named = KEY_LABELS[name];
  if (named !== undefined) return named;
  const digit = DIGITS.indexOf(name);
  if (digit >= 0) return String(digit);
  const numpadDigit = DIGITS.indexOf(name.replace('NUMPAD_', ''));
  if (name.startsWith('NUMPAD_') && numpadDigit >= 0) return `Num ${numpadDigit}`;
  if (/^([A-Z]|F\d{1,2})$/.test(name)) return name; // letters, F1 … F12
  return name
    .split('_')
    .map((word) => word.charAt(0) + word.slice(1).toLowerCase())
    .join(' ');
}

/** The first key of an action, for on-screen hints ("Replay (R)", "Hold Space to skip"). */
export function keyHint(bindings: Bindings, action: Action): string {
  const key = bindings[action][0];
  return key === undefined ? '?' : keyLabel(key);
}

/** How the menus are moved, for the title's hint: "Arrows/WASD" while the move keys are the defaults. */
export function menuMoveHint(bindings: Bindings): string {
  const moves: Action[] = ['moveUp', 'moveDown', 'moveLeft', 'moveRight'];
  if (moves.every((action) => bindings[action].join() === DEFAULT_BINDINGS[action].join())) return 'Arrows/WASD';
  return `${keyHint(bindings, 'moveUp')}/${keyHint(bindings, 'moveDown')}`;
}

const DIGITS = ['ZERO', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE'];

const KEY_LABELS: Readonly<Record<string, string>> = {
  UP: 'Up',
  DOWN: 'Down',
  LEFT: 'Left',
  RIGHT: 'Right',
  ESC: 'Esc',
  CTRL: 'Ctrl',
  NUMPAD_ADD: 'Num +',
  NUMPAD_SUBTRACT: 'Num -',
  SEMICOLON: ';',
  SEMICOLON_FIREFOX: ';',
  COLON: ':',
  PLUS: '=',
  COMMA: ',',
  COMMA_FIREFOX: ',',
  COMMA_FIREFOX_WINDOWS: ',',
  MINUS: '-',
  PERIOD: '.',
  FORWARD_SLASH: '/',
  BACK_SLASH: '\\',
  QUOTES: "'",
  BACKTICK: '`',
  OPEN_BRACKET: '[',
  BRACKET_LEFT_FIREFOX: '[',
  CLOSED_BRACKET: ']',
  BRACKET_RIGHT_FIREFOX: ']',
};

function findRow(rowId: string): BindingRow {
  const row = BINDING_ROWS.find((candidate) => candidate.id === rowId);
  if (!row) throw new Error(`no binding row '${rowId}'`);
  return row;
}

function withRowKeys(bindings: Bindings, row: BindingRow, keys: readonly string[]): Bindings {
  const next = { ...bindings };
  for (const action of row.actions) next[action] = [...keys];
  return next;
}
