// The recording behind tests/core/noTrial.test.ts: what the maze rules did, tick by tick, before
// Milestone 4 added the final-trial hooks. A plain JavaScript file for the same reason as
// publicFiles.js (no Node type definitions in the project); simRecording.d.ts gives the types.
//
// To make a new recording (only when a rule change is meant to change play):
//   $env:WYRM_RECORD_SIM = '1'; npx vitest run tests/core/noTrial.test.ts; Remove-Item Env:WYRM_RECORD_SIM
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const FILE = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'tests', 'core', 'noTrialRecording.json');

/** True when the test should write a new recording instead of comparing with the old one. */
export function recordingRequested() {
  return process.env.WYRM_RECORD_SIM === '1';
}

/** The saved recording, parsed. */
export function readRecording() {
  return JSON.parse(readFileSync(FILE, 'utf8'));
}

/** Saves a new recording (pretty-printed, one run per line block). */
export function writeRecording(recording) {
  writeFileSync(FILE, `${JSON.stringify(recording, null, 1)}\n`, 'utf8');
}
