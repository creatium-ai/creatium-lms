'use server';

import {
  archiveItem,
  changeItem,
  type ArchiveItemResult,
  type ChangeItemResult,
} from './change-item';

// Server actions, so Next.js checks that a call comes from this site before they run. The
// arguments are typed for the screen only: they are read again as untrusted input.
export async function changeItemAction(id: string, body: unknown): Promise<ChangeItemResult> {
  return changeItem(id, body);
}

export async function archiveItemAction(id: string, archived: boolean): Promise<ArchiveItemResult> {
  return archiveItem(id, archived);
}
