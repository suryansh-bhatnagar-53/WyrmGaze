// Types for simRecording.js (plain JavaScript, because the project has no Node type definitions).

/** True when the test should write a new recording instead of comparing with the old one. */
export function recordingRequested(): boolean;

/** The saved recording, parsed. Check its shape before trusting it. */
export function readRecording(): unknown;

/** Saves a new recording. */
export function writeRecording(recording: unknown): void;
