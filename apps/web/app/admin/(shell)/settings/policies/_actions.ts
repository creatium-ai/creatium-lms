'use server';

import type { CompanyPolicy } from '@open-lms/contracts';
import { deleteDraft, savePolicy, stopPolicy } from './_state/save';
import type { Refused } from './_state/save';

export type SaveResult = { kind: 'saved'; policy: CompanyPolicy } | Refused;
export type StopResult = { kind: 'stopped'; policy: CompanyPolicy } | Refused;
export type DeleteResult = { kind: 'deleted' } | Refused;

// Server actions, so Next.js checks that a call comes from this site before it runs. What comes
// is read again as untrusted input by the function it is handed to.
export async function savePolicyAction(id: unknown, input: unknown): Promise<SaveResult> {
  return savePolicy(id, input);
}

export async function deleteDraftAction(id: unknown, revision: unknown): Promise<DeleteResult> {
  return deleteDraft(id, revision);
}

export async function stopPolicyAction(id: unknown, revision: unknown): Promise<StopResult> {
  return stopPolicy(id, revision);
}
