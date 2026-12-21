import Phaser from 'phaser';
import { COLORS, GAME_WIDTH } from '../display';
import { addText } from './text';

/**
 * Draws the end-screen table (lines from runReport.ts), centred, starting at
 * `top`. The header is dimmed; the rows line up because every line has the
 * same length and the font is monospace. Returns the y just below the table.
 */
export function drawReportTable(scene: Phaser.Scene, top: number, lines: readonly string[]): number {
  const [header, ...rows] = lines;
  const headerText = addText(scene, GAME_WIDTH / 2, top, header ?? '', 'small', COLORS.dimText).setOrigin(0.5, 0);
  const rowsText = addText(scene, GAME_WIDTH / 2, top + headerText.height + 2, rows.join('\n'), 'small')
    .setOrigin(0.5, 0)
    .setLineSpacing(2);
  return rowsText.y + rowsText.height;
}
