'use server';

import type { Badge } from '@open-lms/contracts';
import { giveTo, removeBadge, saveBadge, takeFrom } from './_state/save';
import type { Refused } from './_state/save';

export type SaveResult = { kind: 'saved'; badge: Badge } | Refused;
export type DoneResult = { kind: 'done' } | Refused;

// Server actions, so Next.js checks that a call comes from this site before it runs. What comes
// is read again as untrusted input by the function it is handed to.
export async function saveBadgeAction(id: unknown, input: unknown): Promise<SaveResult> {
  return saveBadge(id, input);
}

export async function deleteBadgeAction(id: unknown, revision: unknown): Promise<DoneResult> {
  return removeBadge(id, revision);
}

export async function giveBadgeAction(id: unknown, userId: unknown): Promise<DoneResult> {
  return giveTo(id, userId);
}

export async function takeBadgeBackAction(id: unknown, userId: unknown): Promise<DoneResult> {
  return takeFrom(id, userId);
}
