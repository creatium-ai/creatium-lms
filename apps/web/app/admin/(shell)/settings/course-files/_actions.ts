'use server';

import { deleteFile } from './_delete';
import { saveBackups, type SaveResult } from './_save';

// Server actions, so Next.js checks that a call comes from this site before they run.
export async function saveBackupsAction(input: unknown): Promise<SaveResult> {
  return saveBackups(input);
}

export async function deleteBackupAction(id: string): Promise<string | null> {
  return deleteFile(id);
}
