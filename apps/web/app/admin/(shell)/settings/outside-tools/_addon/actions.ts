'use server';

import {
  installFromFile,
  readFile,
  updateFromFile,
  type InstallResult,
  type ReadResult,
} from './install';
import { setPaused, type PauseResult } from './pause';

// Server actions, so Next.js checks that a call comes from this site before it runs. What comes
// is read again as untrusted input by the function it is handed to.
export async function readAddonAction(input: unknown): Promise<ReadResult> {
  return readFile(input);
}

export async function installAddonAction(input: unknown): Promise<InstallResult> {
  return installFromFile(input);
}

export async function updateAddonAction(input: unknown): Promise<InstallResult> {
  return updateFromFile(input);
}

export async function pauseAddonAction(
  id: unknown,
  isPaused: unknown,
  drops?: unknown,
): Promise<PauseResult> {
  return setPaused(id, isPaused, drops);
}
