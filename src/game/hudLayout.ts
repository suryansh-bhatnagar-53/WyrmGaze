/**
 * Where the HUD strip's text goes (HudScene draws it). No Phaser, so the font tests can check every
 * label fits its slot in the real font. In game pixels; the strip is 480 × 30.
 */

/** The two rows of labels: the top edge of each line (Wyrm 6's capitals are 6 px tall). */
export const HUD_ROW_Y = [5, 17] as const;

/** Each column of labels: its left edge, and how wide a label may be before it meets the next thing. */
export const HUD_COLUMNS = {
  /** "MAZE n/6" over the cave's name, right of the hearts, up to the Wyrm's eyes (84 px wide, centred). */
  maze: { x: 48, width: 146 },
  /** "HUNTERS n" over "STEPS n". */
  counts: { x: 300, width: 76 },
  /** The timer ("TIME 1:15", "LAVA!", Lava Rush's "MOVE WHEN READY 0:15") over the mute state. */
  time: { x: 380, width: 96 },
} as const;

/** The mute state under the timer, naming the mute key as Options → Controls has it ("M: SOUND ON"). */
export function hudMuteLabel(muteKeyLabel: string, muted: boolean): string {
  return `${muteKeyLabel.toUpperCase()}: ${muted ? 'MUTED' : 'SOUND ON'}`;
}
