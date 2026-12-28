'use server';

import { deleteForGood, restoreDeleted, type ForGoodResult, type RestoreResult } from './change';

// Server actions, so Next.js checks that a call comes from this site before they run.
export async function restoreDeletedAction(id: string, deletion: string): Promise<RestoreResult> {
  return restoreDeleted(id, deletion);
}

export async function deleteForGoodAction(id: string, deletion: string): Promise<ForGoodResult> {
  return deleteForGood(id, deletion);
}
