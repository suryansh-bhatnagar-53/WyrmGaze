/**
 * Every string the game can put on screen uses only glyphs its font has (Suryansh, 2026-12-23).
 *
 * BitmapText skips a character its font lacks, without an error: a "→" in a line would quietly
 * leave a gap. So two checks:
 * 1. Here, a scan of the source: every string literal and every piece of template-literal text in
 *    src/game, in the dev readout (core/readout.ts, the only core file with on-screen text: the rest
 *    of core/ speaks to the console and the tests), and every string value in src/data's JSON (cave,
 *    hunter and challenge names). It reads the code with the TypeScript compiler's own parser, so
 *    comments are skipped and every kind of string is found. A scan can't tell which font will draw a
 *    literal, so it holds each one to the characters all four fonts share (today all four have the
 *    same 103). Text for the console and errors (console.*, throw, new Error) never reaches the
 *    screen and is skipped.
 * 2. Lines built from parts at run time (the Verdict screen, the cards, the end table, the disclaimer
 *    ...) are also measured in their own font by the width tests (fontMetrics, verdictText, cardText,
 *    screenText), and textWidth() throws for a missing glyph.
 */
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { listProjectFiles, readProjectText } from '../../scripts/publicFiles.js';
import { FONTS } from '../../src/game/assets/manifest';
import { fontMetrics, type FontName } from './gameFonts';

interface FoundString {
  /** File and line (or JSON path). */
  readonly where: string;
  readonly text: string;
}

/** True for code whose strings only go to the console or into an error, never to the screen. */
function isForTheConsole(node: ts.Node): boolean {
  if (ts.isThrowStatement(node)) return true;
  // new Error(...), new TypeError(...)
  if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text.endsWith('Error')) return true;
  // console.warn(...), console.log(...)
  const callee = ts.isCallExpression(node) ? node.expression : null;
  return callee !== null && ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression) && callee.expression.text === 'console';
}

/** Every string in a piece of TypeScript, with its line: literals, and the text parts of template literals. */
function stringsInCode(name: string, code: string): FoundString[] {
  const source = ts.createSourceFile(name, code, ts.ScriptTarget.Latest, true);
  const found: FoundString[] = [];
  const add = (node: ts.Node, text: string): void => {
    if (text === '') return;
    const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
    found.push({ where: `${name}:${line + 1}`, text });
  };
  const visit = (node: ts.Node): void => {
    // Module paths and console or error messages: not on screen.
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node) || isForTheConsole(node)) return;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      add(node, node.text);
    } else if (ts.isTemplateExpression(node)) {
      // `MAZE ${n}/6`: the text between the ${...} parts (the parts themselves are visited below).
      add(node.head, node.head.text);
      for (const span of node.templateSpans) add(span.literal, span.literal.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** Every string value in a JSON file, with its path inside the file. */
function stringsInJson(name: string, json: unknown): FoundString[] {
  const found: FoundString[] = [];
  const walk = (value: unknown, at: string): void => {
    if (typeof value === 'string') found.push({ where: `${name} ${at}`, text: value });
    else if (Array.isArray(value)) value.forEach((item, index) => walk(item, `${at}[${index}]`));
    else if (typeof value === 'object' && value !== null) for (const [key, item] of Object.entries(value)) walk(item, `${at}.${key}`);
  };
  walk(json, '$');
  return found;
}

/** The character codes every one of the four fonts has. */
function charactersAllFontsHave(): Set<number> {
  const sets = (Object.keys(FONTS) as FontName[]).map((font) => new Set(fontMetrics(font).advance.keys()));
  const [first = new Set<number>(), ...rest] = sets;
  return new Set([...first].filter((code) => rest.every((set) => set.has(code))));
}

/** "file:line: "text" has → (U+2192)" for each character of a string that no font may lack. */
function problemsIn(strings: readonly FoundString[], allowed: ReadonlySet<number>): string[] {
  const problems: string[] = [];
  for (const { where, text } of strings) {
    const missing = [...new Set([...text].filter((char) => !allowed.has(char.codePointAt(0) ?? 0)))];
    for (const char of missing) {
      const code = (char.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0');
      problems.push(`${where}: ${JSON.stringify(text)} has ${char} (U+${code})`);
    }
  }
  return problems;
}

describe('the source scan', () => {
  it('finds literals and template text, and skips comments, module paths and console or error messages', () => {
    const code = [
      '// a comment with → in it',
      "import { x } from './a→b';",
      "const shown = 'Hello';",
      'const built = `MAZE ${n}/6 · ${name}`;',
      "console.warn('dev → only');",
      "throw new Error('never → shown');",
      "const nested = pick(['A', `B`]);",
    ].join('\n');
    expect(stringsInCode('sample.ts', code)).toEqual([
      { where: 'sample.ts:3', text: 'Hello' },
      { where: 'sample.ts:4', text: 'MAZE ' },
      { where: 'sample.ts:4', text: '/6 · ' },
      { where: 'sample.ts:7', text: 'A' },
      { where: 'sample.ts:7', text: 'B' },
    ]);
  });

  it('names the file, the line, the string and the character', () => {
    const allowed = new Set([...'Options > Accessibility'].map((char) => char.codePointAt(0) ?? 0));
    expect(problemsIn([{ where: 'a.ts:9', text: 'Options → Accessibility' }], allowed)).toEqual([
      'a.ts:9: "Options → Accessibility" has → (U+2192)',
    ]);
  });

  it('reads the real game: the prompt on the first screen and the cave names are found', () => {
    const boot = stringsInCode('BootScene.ts', readProjectText('src/game/scenes/BootScene.ts'));
    expect(boot.map((found) => found.text)).toContain('PRESS ANY KEY');
    const caves = listProjectFiles('src/data', ['.json']).flatMap((path) => stringsInJson(path, JSON.parse(readProjectText(path))));
    expect(caves.map((found) => found.text)).toContain("Wyrm's Antechamber");
  });
});

describe('every on-screen string uses only glyphs its font has', () => {
  it('in src/game, the dev readout and src/data: only characters all four fonts share', () => {
    const allowed = charactersAllFontsHave();
    // "\n" is no glyph: BitmapText starts a new line there (and the maze shader's GLSL is full of them).
    allowed.add('\n'.charCodeAt(0));
    const codeFiles = [...listProjectFiles('src/game', ['.ts']), 'src/core/readout.ts'];
    const strings = [
      ...codeFiles.flatMap((path) => stringsInCode(path, readProjectText(path))),
      ...listProjectFiles('src/data', ['.json']).flatMap((path) => stringsInJson(path, JSON.parse(readProjectText(path)))),
    ];
    expect(strings.length).toBeGreaterThan(500);
    expect(problemsIn(strings, allowed)).toEqual([]);
    // It parses every game file with TypeScript's parser, so it grows with the game: about 1.5 s alone,
    // but over Vitest's default 5 s with the whole suite running beside it on a slow laptop.
  }, 20_000);
});
