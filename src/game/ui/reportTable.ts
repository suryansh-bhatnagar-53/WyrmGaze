import Phaser from 'phaser';
import { COLORS, GAME_WIDTH } from '../display';
import { REPORT_COLUMNS, REPORT_COLUMN_GAP, reportWidth, type ReportRow } from '../runReport';
import { addText } from './text';

/** Rows are the font's 9 px line plus 2 px of space. */
const ROW_HEIGHT = 11;

/**
 * Draws the end-screen table (rows from runReport.ts, the header first), centred on the screen,
 * starting at `top`. Each cell is its own text at its column's x, left- or right-aligned, because
 * the font isn't monospace. The header is dimmed. Returns the y just below the table.
 */
export function drawReportTable(scene: Phaser.Scene, top: number, rows: readonly ReportRow[]): number {
  const left = Math.round((GAME_WIDTH - reportWidth()) / 2);
  rows.forEach((row, rowIndex) => {
    const y = top + rowIndex * ROW_HEIGHT;
    const color = rowIndex === 0 ? COLORS.dimText : COLORS.text;
    let x = left;
    REPORT_COLUMNS.forEach((column, columnIndex) => {
      const cell = addText(scene, column.align === 'right' ? x + column.width : x, y, row[columnIndex] ?? '', 'ui', color);
      if (column.align === 'right') cell.setOrigin(1, 0);
      x += column.width + REPORT_COLUMN_GAP;
    });
  });
  return top + rows.length * ROW_HEIGHT;
}
