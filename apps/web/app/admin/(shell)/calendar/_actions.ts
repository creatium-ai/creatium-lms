'use server';

import { removeEvent, saveEvent, type Result } from './_state/save';

// Server actions, so Next.js checks that a call comes from this site before it runs. What comes
// is read again as untrusted input by the function it is handed to.
export async function saveEventAction(id: unknown, input: unknown): Promise<Result> {
  return saveEvent(id, input);
}

export async function deleteEventAction(id: unknown, revision: unknown): Promise<Result> {
  return removeEvent(id, revision);
}
