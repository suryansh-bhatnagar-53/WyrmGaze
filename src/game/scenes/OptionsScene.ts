import Phaser from 'phaser';
import { hasProgress, resetProgress, type Settings, type TextSpeed } from '../../core/save';
import { ATLASES, SFX } from '../assets/manifest';
import { playSfx } from '../audio/sfx';
import { COLORS, GAME_WIDTH, fullScreenAvailable, setFullScreen } from '../display';
import { currentBindings, isActionKey, keyNameFor, type Action } from '../input/actions';
import { assignKey, bindingsToSave, clearKey, fixedKeyMessage, fixedKeyOf, keyLabel, rowKeys, type BindingChange } from '../input/bindings';
import {
  OPTION_ROWS,
  OPTION_SECTIONS,
  OPTIONS_BACK_LABEL,
  OPTIONS_CREDITS,
  OPTIONS_LAYOUT as L,
  OPTIONS_MESSAGES,
  RESET_QUESTION,
  SECTION_NOTES,
  TEXT_SPEED_SAMPLE,
  choiceChange,
  choiceLabel,
  nextChoice,
  optionsHelp,
  sliderFillPx,
  sliderLabel,
  sliderStep,
  sliderValueAt,
  type KeysRow,
  type OptionRow,
  type SliderRow,
} from '../optionsRows';
import { flashCamera, shakeCamera } from '../render/cameraEffects';
import { SceneKey } from '../sceneKeys';
import { saves } from '../storage/saveStore';
import { createFlameCursor, kitBox, type FlameCursor } from '../ui/kit';
import { drawDimLayer } from '../ui/placeholder';
import { addText, setTextColor } from '../ui/text';
import { typeTexts, type Typing } from '../ui/typewriter';

export interface OptionsSceneData {
  /** The paused scene underneath (Title or Pause) to hand control back to. */
  returnTo: SceneKey;
}

/** Which column takes Up and Down: the sections on the left, or the rows of the open section. */
type Focus = 'sections' | 'rows';

/** A key slot waiting for a key (Controls), or Reset progress waiting for yes or no (Data). */
type Waiting = { readonly kind: 'key'; readonly slot: number } | { readonly kind: 'confirmReset' } | null;

/** A message (a key moved, progress reset) stays this long in the help line's place. */
const MESSAGE_MS = 2500;
/** The pitch of the notes and credits lines (Wyrm 6's line is 9 px). */
const TEXT_PITCH = L.textPitch;

/**
 * The Options overlay, opened from the title menu or the pause menu (Milestone 5, phase 4). The
 * sections down the left (Audio, Display, Gameplay, Accessibility, Controls, Data, Credits, Back), the
 * open section's rows on the right (optionsRows.ts), drawn with pack v1.8's UI kit.
 *
 * Keys: Up/Down choose, Enter or Right opens a section; in a section Left/Right change a value, Enter
 * switches or acts, Esc goes back to the sections; Esc there closes Options. The mouse works too.
 * Every change is saved at once (storage/saveStore.ts) and takes effect at once: the sound
 * (AssetScene), the picture (display.ts), the keys (input/actions.ts reads them at every press).
 */
export class OptionsScene extends Phaser.Scene {
  private returnTo: SceneKey = SceneKey.Title;
  /** The selected section, or OPTION_SECTIONS.length for Back. */
  private section = 0;
  private row = 0;
  /** On a key row: which of its two keys. */
  private slot = 0;
  private focus: Focus = 'sections';
  private waiting: Waiting = null;
  private message: string | null = null;
  private messageTimer: Phaser.Time.TimerEvent | null = null;
  /** The page needs drawing again (drawn in update(), never inside an input handler: see markDirty). */
  private dirty = true;
  private closing = false;
  /**
   * The Gameplay page's text speed sample. Not part of `page`: it stays (and keeps typing) through
   * the page's redraws (a hover redraws it), and starts again only when the page opens or the speed
   * changes.
   */
  private sample: { readonly text: Phaser.GameObjects.BitmapText; readonly speed: TextSpeed; readonly typing: Typing } | null = null;
  private sectionTexts: Phaser.GameObjects.BitmapText[] = [];
  /** Everything on the right-hand page, made again on every change. */
  private page: Phaser.GameObjects.GameObject[] = [];
  private cursor!: FlameCursor;
  private help!: Phaser.GameObjects.BitmapText;

  constructor() {
    super(SceneKey.Options);
  }

  init(data: OptionsSceneData): void {
    this.returnTo = data.returnTo;
    this.section = 0;
    this.row = 0;
    this.slot = 0;
    this.focus = 'sections';
    this.waiting = null;
    this.message = null;
    this.messageTimer = null;
    this.dirty = true;
    this.closing = false;
    this.sample = null;
    this.sectionTexts = [];
    this.page = [];
  }

  create(): void {
    drawDimLayer(this, 0.85);
    kitBox(this, 'panel', L.panel.x, L.panel.y, L.panel.width, L.panel.height);
    addText(this, GAME_WIDTH / 2, L.titleY, 'OPTIONS', 'heading', COLORS.crimsonText).setOrigin(0.5);
    this.add.rectangle(L.dividerX, L.firstRowY - 8, 1, 8 * L.rowPitch, COLORS.panelEdge).setOrigin(0);

    const labels = [...OPTION_SECTIONS.map((section) => section.label), OPTIONS_BACK_LABEL];
    this.sectionTexts = labels.map((label, index) => {
      const text = addText(this, L.sectionX, rowY(index), label).setOrigin(0, 0.5);
      text.setInteractive({ useHandCursor: true });
      text.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OVER, () => {
        if (this.waiting || (this.focus === 'sections' && this.section === index)) return;
        this.focus = 'sections';
        this.selectSection(index);
        // From the rows to the open section's own label the section stays the same, but the focus
        // (and the cursor) moved: selectSection() alone wouldn't redraw.
        this.markDirty();
      });
      text.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, () => {
        if (this.waiting) return;
        this.selectSection(index);
        this.focus = 'sections';
        this.activate();
      });
      return text;
    });

    this.cursor = createFlameCursor(this, 1);
    this.help = addText(this, GAME_WIDTH / 2, L.helpY, '', 'ui', COLORS.dimText).setOrigin(0.5);

    // One listener for every key, so a key that starts a key change can't also be taken as the new key.
    this.input.keyboard?.on(Phaser.Input.Keyboard.Events.ANY_KEY_DOWN, (event: KeyboardEvent) => this.onKey(event));
    this.drawPage();
  }

  override update(): void {
    if (this.dirty) this.drawPage();
  }

  // ---------------------------------------------------------------------------
  // Keys.

  private onKey(event: KeyboardEvent): void {
    if (this.closing) return;
    const code = event.keyCode;
    if (this.waiting?.kind === 'key') {
      if (!event.repeat) this.takeKey(code);
      return;
    }
    const is = (action: Action): boolean => isActionKey(action, code);
    if (this.waiting?.kind === 'confirmReset') {
      if (event.repeat) return;
      if (is('confirm')) this.resetProgressNow();
      else if (is('back')) this.cancelWaiting();
      return;
    }
    // Holding a direction repeats it (sliders slide); Enter and Esc act once per press.
    if (is('moveUp')) this.moveSelection(-1);
    else if (is('moveDown')) this.moveSelection(1);
    else if (is('moveLeft')) this.change(-1);
    else if (is('moveRight')) this.change(1);
    else if (event.repeat) return;
    else if (is('confirm')) this.activate();
    else if (is('back')) this.back();
  }

  /** Up/Down: the next section, or the next row of the open one, wrapping round. */
  private moveSelection(direction: 1 | -1): void {
    if (this.focus === 'sections') {
      const count = OPTION_SECTIONS.length + 1;
      this.selectSection((this.section + direction + count) % count);
      return;
    }
    const rows = this.rows();
    this.row = (this.row + direction + rows.length) % rows.length;
    this.slot = 0;
    playSfx(this, SFX.uiMove);
    this.markDirty();
  }

  private selectSection(index: number): void {
    if (index === this.section) return;
    this.section = index;
    this.row = 0;
    this.slot = 0;
    playSfx(this, SFX.uiMove);
    this.markDirty();
  }

  /** Enter (or a click): open a section, or use the selected row. */
  private activate(): void {
    // The text speed sample: Enter shows the rest, as on the Wyrm's screens. Only while the Gameplay
    // page is the one selected: after a move to another section, not yet redrawn, the sample still on
    // screen belongs to the page being left.
    if (this.sample && !this.sample.typing.done() && OPTION_SECTIONS[this.section]?.id === 'gameplay') {
      this.sample.typing.finish();
      return;
    }
    if (this.focus === 'sections') {
      if (this.section === OPTION_SECTIONS.length) {
        this.close();
        return;
      }
      if (this.rows().length === 0) return; // Credits: only words
      playSfx(this, SFX.uiSelect);
      this.focus = 'rows';
      this.markDirty();
      return;
    }
    const row = this.currentRow();
    if (!row) return;
    switch (row.kind) {
      case 'toggle':
        this.toggle(row.setting);
        break;
      case 'choice':
        this.setChoice(row, nextChoice(row, String(saves().settings[row.setting]), 1));
        break;
      case 'keys':
        this.startKeyChange(row);
        break;
      case 'button':
        if (row.action === 'resetKeys') this.resetKeys();
        else this.askResetProgress();
        break;
      case 'slider':
        break;
    }
  }

  /** Left/Right: change the selected row's value (or pick a key slot); Right on a section opens it. */
  private change(direction: 1 | -1): void {
    if (this.focus === 'sections') {
      if (direction === 1) this.activate();
      return;
    }
    const row = this.currentRow();
    if (!row) return;
    switch (row.kind) {
      case 'slider':
        this.setSlider(row, sliderStep(row, saves().settings[row.setting], direction));
        break;
      case 'toggle':
        this.toggle(row.setting);
        break;
      case 'choice':
        this.setChoice(row, nextChoice(row, String(saves().settings[row.setting]), direction));
        break;
      case 'keys': {
        const slot = Math.min(1, Math.max(0, this.slot + direction));
        if (slot !== this.slot) playSfx(this, SFX.uiMove);
        this.slot = slot;
        this.markDirty();
        break;
      }
      case 'button':
        break;
    }
  }

  /** Esc: from a section back to the list; from the list, close Options. */
  private back(): void {
    if (this.focus === 'rows') {
      playSfx(this, SFX.uiBack);
      this.focus = 'sections';
      this.markDirty();
      return;
    }
    playSfx(this, SFX.uiBack);
    this.close();
  }

  // ---------------------------------------------------------------------------
  // Changing settings.

  private setSlider(row: SliderRow, value: number): void {
    if (value === saves().settings[row.setting]) return;
    this.save({ [row.setting]: value }); // row.setting is always a number setting (SliderRow)
    // One tick per step (pack v1.8), at the new volumes, so the sound sliders can be heard as they move.
    playSfx(this, SFX.uiSliderTick);
  }

  private toggle(setting: 'muted' | 'fullScreen' | 'reduceShake' | 'reduceFlashes'): void {
    const on = !saves().settings[setting];
    if (setting === 'fullScreen') {
      if (!fullScreenAvailable(this.game)) {
        this.showMessage(OPTIONS_MESSAGES.noFullScreen);
        return;
      }
      // From this key press or click: a browser only allows full screen then.
      setFullScreen(this.game, on);
      this.markDirty();
    } else {
      this.save({ [setting]: on });
    }
    playSfx(this, SFX.uiSelect);
    // A sample of what the setting does, through the same helpers the game uses.
    if (setting === 'reduceShake') shakeCamera(this, 200, 0.01);
    if (setting === 'reduceFlashes' && on) flashCamera(this, 250, 0xffffff);
  }

  private setChoice(row: Extract<OptionRow, { kind: 'choice' }>, value: string): void {
    this.save(choiceChange(row, value));
    playSfx(this, SFX.uiMove);
  }

  private save(changes: Partial<Settings>): void {
    saves().updateSettings(changes);
    this.markDirty();
  }

  // ---------------------------------------------------------------------------
  // Controls.

  private startKeyChange(row: KeysRow): void {
    const fixedMessage = fixedKeyMessage(row.binding);
    if (this.slot === 0 && fixedMessage !== null) {
      this.showMessage(fixedMessage);
      return;
    }
    playSfx(this, SFX.uiSelect);
    this.waiting = { kind: 'key', slot: this.slot };
    this.markDirty();
  }

  /** The key pressed while a slot waits: Esc cancels, Backspace empties the slot, anything else goes in it. */
  private takeKey(code: number): void {
    const row = this.currentRow();
    const waiting = this.waiting;
    if (row?.kind !== 'keys' || waiting?.kind !== 'key') return;
    const name = keyNameFor(code);
    if (name === 'ESC') {
      this.cancelWaiting();
      return;
    }
    if (name === 'BACKSPACE') {
      this.applyBindings(clearKey(currentBindings(), row.binding.id, waiting.slot));
      return;
    }
    if (name === null) {
      this.waiting = null;
      this.showMessage(OPTIONS_MESSAGES.keyUnusable);
      return;
    }
    this.applyBindings(assignKey(currentBindings(), row.binding.id, waiting.slot, name));
  }

  private applyBindings(change: BindingChange): void {
    this.waiting = null;
    if (change.changed) {
      saves().updateSettings({ bindings: bindingsToSave(change.bindings) });
      playSfx(this, SFX.uiSelect);
    }
    if (change.message) this.showMessage(change.message);
    this.markDirty();
  }

  private resetKeys(): void {
    saves().updateSettings({ bindings: {} });
    playSfx(this, SFX.uiSelect);
    this.showMessage(OPTIONS_MESSAGES.keysReset);
  }

  // ---------------------------------------------------------------------------
  // Data.

  /** Why Reset progress can't be used now, or null. */
  private resetBlocked(): string | null {
    if (this.returnTo !== SceneKey.Title) return OPTIONS_MESSAGES.resetDuringRun;
    if (!hasProgress(saves().current)) return OPTIONS_MESSAGES.nothingToReset;
    return null;
  }

  private askResetProgress(): void {
    const blocked = this.resetBlocked();
    if (blocked) {
      this.showMessage(blocked);
      return;
    }
    playSfx(this, SFX.uiSelect);
    this.waiting = { kind: 'confirmReset' };
    this.markDirty();
  }

  private resetProgressNow(): void {
    // The settings stay (D7); the title greys out Continue when it resumes.
    saves().update(resetProgress);
    this.waiting = null;
    playSfx(this, SFX.uiSelect);
    this.showMessage(OPTIONS_MESSAGES.progressReset);
  }

  private cancelWaiting(): void {
    this.waiting = null;
    playSfx(this, SFX.uiBack);
    this.markDirty();
  }

  // ---------------------------------------------------------------------------
  // Drawing.

  /**
   * Draws the page again on the next frame. Not at once: a click's handler would destroy the very
   * object Phaser is still handing the click to.
   */
  private markDirty(): void {
    this.dirty = true;
  }

  private showMessage(text: string): void {
    this.message = text;
    this.messageTimer?.remove();
    this.messageTimer = this.time.delayedCall(MESSAGE_MS, () => {
      this.message = null;
      this.markDirty();
    });
    this.markDirty();
  }

  private rows(): readonly OptionRow[] {
    const section = OPTION_SECTIONS[this.section];
    return section ? OPTION_ROWS[section.id] : [];
  }

  private currentRow(): OptionRow | undefined {
    return this.rows()[this.row];
  }

  private drawPage(): void {
    this.dirty = false;
    for (const object of this.page) object.destroy();
    this.page = [];

    this.sectionTexts.forEach((text, index) => {
      const selected = index === this.section;
      setTextColor(text, selected ? (this.focus === 'sections' ? COLORS.highlight : COLORS.text) : COLORS.dimText);
    });

    const section = OPTION_SECTIONS[this.section];
    if (section?.id === 'credits') this.drawCredits();
    else this.rows().forEach((row, index) => this.drawRow(row, index));
    const notes = section ? SECTION_NOTES[section.id] : undefined;
    const notesY = rowY(this.rows().length) + 4;
    (notes ?? []).forEach((line, index) => {
      this.page.push(addText(this, L.labelX, notesY + index * TEXT_PITCH, line, 'ui', COLORS.dimText).setOrigin(0, 0.5));
    });
    const speed = saves().settings.textSpeed;
    if (section?.id !== 'gameplay') this.removeSample();
    else if (this.sample?.speed !== speed) {
      this.removeSample();
      const text = addText(this, L.labelX, notesY + (notes?.length ?? 0) * TEXT_PITCH + 6, TEXT_SPEED_SAMPLE, 'ui', COLORS.highlight).setOrigin(0, 0.5);
      this.sample = { text, speed, typing: typeTexts(this, [text], speed) };
    }

    if (this.focus === 'sections') this.cursor.moveTo(L.sectionX - 7, rowY(this.section));
    else this.cursor.moveTo(L.labelX - 7, rowY(this.row));
    this.cursor.setVisible(!(section?.id === 'credits' && this.focus === 'rows'));
    this.drawHelp();
  }

  /** Takes the text speed sample away (its typing stopped first: it would go on writing to a destroyed text). */
  private removeSample(): void {
    if (!this.sample) return;
    this.sample.typing.finish();
    this.sample.text.destroy();
    this.sample = null;
  }

  private drawRow(row: OptionRow, index: number): void {
    const y = rowY(index);
    const selected = this.focus === 'rows' && index === this.row;
    const settings = saves().settings;
    const disabled =
      (row.kind === 'toggle' && row.setting === 'fullScreen' && !fullScreenAvailable(this.game)) ||
      (row.kind === 'button' && row.action === 'resetProgress' && this.resetBlocked() !== null);
    const labelColor = disabled ? COLORS.disabledText : selected ? COLORS.highlight : COLORS.text;
    let label: string = row.label;
    if (row.kind === 'button' && row.action === 'resetProgress' && this.waiting?.kind === 'confirmReset') label = RESET_QUESTION;
    const labelText = addText(this, L.labelX, y, label, 'ui', this.waiting?.kind === 'confirmReset' && selected ? COLORS.crimsonText : labelColor);
    this.page.push(labelText.setOrigin(0, 0.5));

    switch (row.kind) {
      case 'slider': {
        const value = settings[row.setting];
        const top = y - 1;
        const fill = sliderFillPx(row, value, L.sliderWidth);
        this.page.push(
          this.add.image(L.controlX, top, ATLASES.uiKit.key, 'slider_track').setOrigin(0),
          this.add.image(L.controlX, top, ATLASES.uiKit.key, 'slider_fill').setOrigin(0).setCrop(0, 0, fill, 3),
          this.add.image(L.controlX + fill - 2, top - 2, ATLASES.uiKit.key, 'slider_knob').setOrigin(0),
          addText(this, L.controlX + L.sliderWidth + L.sliderLabelGap, y, sliderLabel(value), 'ui', labelColor).setOrigin(0, 0.5),
        );
        break;
      }
      case 'toggle': {
        const on = settings[row.setting];
        this.page.push(
          this.add.image(L.controlX, y - 3, ATLASES.uiKit.key, on ? 'toggle_on' : 'toggle_off').setOrigin(0),
          addText(this, L.controlX + 19, y, on ? 'On' : 'Off', 'ui', labelColor).setOrigin(0, 0.5),
        );
        break;
      }
      case 'choice': {
        const value = String(settings[row.setting]);
        this.page.push(
          this.add.image(L.controlX, y - 3, ATLASES.uiKit.key, 'arrow_left').setOrigin(0),
          addText(this, L.controlX + 3 + L.choiceWidth / 2, y, choiceLabel(row, value), 'ui', labelColor).setOrigin(0.5),
          this.add.image(L.controlX + L.choiceWidth, y - 3, ATLASES.uiKit.key, 'arrow_right').setOrigin(0),
        );
        break;
      }
      case 'keys':
        this.drawKeyCaps(row, y, selected);
        break;
      case 'button':
        break;
    }
    this.page.push(this.rowZone(row, index));
  }

  /** The row's two keys, each on a key cap: the slot being changed shows "...", an empty one "-". */
  private drawKeyCaps(row: KeysRow, y: number, selected: boolean): void {
    const keys = rowKeys(currentBindings(), row.binding);
    const fixed = fixedKeyOf(row.binding);
    for (const slot of [0, 1]) {
      const waitingHere = selected && this.waiting?.kind === 'key' && this.waiting.slot === slot;
      const key = keys[slot];
      const label = waitingHere ? '...' : key === undefined ? '-' : keyLabel(key);
      const text = addText(this, 0, 0, label);
      const width = Math.max(12, Math.ceil(text.width) + 8);
      const x = L.controlX + slot * L.secondKeyX;
      const cap = kitBox(this, 'key_cap', x, y - 6, width, 12);
      const slotSelected = selected && slot === this.slot;
      // The selected cap glows gold (a tint: WebGL only, like the NineSlice itself).
      if ((slotSelected || waitingHere) && cap instanceof Phaser.GameObjects.NineSlice) cap.setTint(COLORS.highlightFill);
      // Draw the label over its cap, centred.
      text.setPosition(x + width / 2, y).setOrigin(0.5).setDepth(1);
      const color = key !== undefined && slot === 0 && key === fixed ? COLORS.dimText : slotSelected ? COLORS.highlight : COLORS.text;
      setTextColor(text, key === undefined && !waitingHere ? COLORS.disabledText : color);
      this.page.push(cap, text);
    }
  }

  /** A row's invisible click area: hover selects it, a click uses the control under the pointer. */
  private rowZone(row: OptionRow, index: number): Phaser.GameObjects.Zone {
    const zone = this.add
      .zone(L.labelX - 12, rowY(index) - L.rowPitch / 2, L.contentRight - L.labelX + 12, L.rowPitch)
      .setOrigin(0)
      .setInteractive({ useHandCursor: true });
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OVER, () => {
      if (this.waiting || (this.focus === 'rows' && this.row === index)) return;
      this.focus = 'rows';
      this.row = index;
      this.slot = 0;
      this.markDirty();
    });
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, (pointer: Phaser.Input.Pointer) => {
      if (this.waiting?.kind === 'key') return;
      if (this.waiting?.kind === 'confirmReset') {
        // A click on the question says yes; a click anywhere else, no.
        if (row.kind === 'button' && row.action === 'resetProgress') this.resetProgressNow();
        else this.cancelWaiting();
        return;
      }
      this.focus = 'rows';
      this.row = index;
      this.clickRow(row, pointer.x);
    });
    return zone;
  }

  private clickRow(row: OptionRow, x: number): void {
    switch (row.kind) {
      case 'slider':
        if (x >= L.controlX - 4 && x <= L.controlX + L.sliderWidth + 4) {
          this.setSlider(row, sliderValueAt(row, (x - L.controlX) / L.sliderWidth));
        }
        break;
      case 'choice':
        if (x >= L.controlX - 4) {
          const value = String(saves().settings[row.setting]);
          this.setChoice(row, nextChoice(row, value, x < L.controlX + L.choiceWidth / 2 ? -1 : 1));
        }
        break;
      case 'keys':
        this.slot = x >= L.controlX + L.secondKeyX ? 1 : 0;
        if (x >= L.controlX - 4) this.startKeyChange(row);
        break;
      case 'toggle':
      case 'button':
        this.activate();
        break;
    }
    this.markDirty();
  }

  private drawCredits(): void {
    const centreX = (L.labelX + L.contentRight) / 2;
    const toneColors = { title: COLORS.highlight, body: COLORS.text, dim: COLORS.dimText } as const;
    OPTIONS_CREDITS.forEach((line, index) => {
      if (line.text === '') return;
      this.page.push(addText(this, centreX, L.firstRowY + index * TEXT_PITCH, line.text, 'ui', toneColors[line.tone]).setOrigin(0.5));
    });
  }

  /** The bottom line: the keys that work now (with the keys in use), or a message. */
  private drawHelp(): void {
    if (this.message !== null) {
      setTextColor(this.help.setText(this.message), COLORS.highlight);
      return;
    }
    const help = optionsHelp(this.focus, this.currentRow(), this.waiting?.kind ?? null, currentBindings());
    setTextColor(this.help.setText(help), COLORS.dimText);
  }

  /**
   * Back to the paused screen underneath. The keys are handed over at once: scene.resume() and
   * scene.stop() wait for the next game frame, and a paused scene ignores keys, so a key pressed in
   * that gap was lost (seen at Checkpoint A, and reproduced by pressing Esc and Down together). So
   * Options stops listening now (`closing`: onKey ignores everything; no more clicks) and the screen
   * underneath resumes now; Options itself stops at the next frame.
   *
   * Not `this.input.keyboard.enabled = false`: Phaser sets that only once, when the scene first
   * boots, so Options would open deaf to every key the next time (found in the browser pass). The
   * pointer's `this.input.enabled` is set again at every start.
   */
  private close(): void {
    if (this.closing) return;
    this.closing = true;
    this.input.enabled = false;
    this.scene.manager.resume(this.returnTo);
    this.scene.stop();
  }
}

/** The middle of line `index` in both columns. */
function rowY(index: number): number {
  return L.firstRowY + index * L.rowPitch;
}
