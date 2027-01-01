'use server';

import { saveBackups, type SaveResult } from './_save';

// A server action, so Next.js checks that a call comes from this site before it runs.
export async function saveBackupsAction(input: unknown): Promise<SaveResult> {
  return saveBackups(input);
}
