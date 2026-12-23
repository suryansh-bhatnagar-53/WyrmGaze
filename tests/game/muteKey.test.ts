/**
 * The mute key works on every screen where the game's own sound plays with no menu in the way: the
 * mazes, the ladder and the intro (Suryansh, after the Checkpoint D hand test: M did nothing in the
 * intro). On the other screens a menu is up, and Options' Mute row does the same job.
 *
 * Muting is one saved setting that AssetScene applies to Phaser's master gain (audio/applyAudio.ts):
 * every sound keeps playing, silent, so the intro's soundtrack stays in step with its video. A scene
 * only has to listen for the key, with enableMuteKey(this). Scenes import Phaser, which can't load in
 * Node, so this test reads their code with the TypeScript compiler's own parser (as
 * onScreenGlyphs.test.ts does) and looks for that call.
 */
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { listProjectFiles, readProjectText } from '../../scripts/publicFiles.js';

/** The scenes where M must work, sorted like listProjectFiles() returns them. */
const SCENES_WITH_THE_MUTE_KEY = [
  'src/game/scenes/IntroScene.ts',
  'src/game/scenes/LadderScene.ts',
  'src/game/scenes/MazeScene.ts',
];

/** Whether the code calls enableMuteKey(this): a real call, not one in a comment or a string. */
function callsEnableMuteKey(name: string, code: string): boolean {
  const source = ts.createSourceFile(name, code, ts.ScriptTarget.Latest, true);
  let found = false;
  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'enableMuteKey' &&
      node.arguments[0]?.kind === ts.SyntaxKind.ThisKeyword
    ) {
      found = true;
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

describe('the mute key', () => {
  it('works in the mazes, on the ladder and in the intro, and nowhere else', () => {
    const scenes = listProjectFiles('src/game/scenes', ['.ts']);
    const withTheKey = scenes.filter((path) => callsEnableMuteKey(path, readProjectText(path)));
    expect(withTheKey).toEqual(SCENES_WITH_THE_MUTE_KEY);
  });

  it('counts only a real call on the scene itself', () => {
    expect(callsEnableMuteKey('a.ts', 'enableMuteKey(this);')).toBe(true);
    expect(callsEnableMuteKey('a.ts', '// enableMuteKey(this);')).toBe(false);
    expect(callsEnableMuteKey('a.ts', "const text = 'enableMuteKey(this)';")).toBe(false);
    expect(callsEnableMuteKey('a.ts', 'enableMuteKey(otherScene);')).toBe(false);
  });
});
