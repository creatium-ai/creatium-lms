'use server';

import { addItem, keepPage, type AddItemResult, type KeepPageResult } from './add-item';

// A server action, so Next.js checks that a call comes from this site before it runs. The
// argument is typed for the screen only: it is read again as untrusted input.
export async function addItemAction(values: unknown): Promise<AddItemResult> {
  return addItem(values);
}

export async function keepPageAction(written: unknown): Promise<KeepPageResult> {
  return keepPage(written);
}
