import 'server-only';
import type { OpenCompanyPolicy } from '@open-lms/contracts';
import { cache } from 'react';
import { usesSample } from '../(learner)/_home/uses-sample';
import { readOpenPolicy } from '../_api/company-policies';
import type { Me } from '../_api/me';

/** How long a new policy can take to be asked for in a tab that was open before. */
const NOTHING_OPEN_MS = 60_000;
/** An API in trouble, or one older than policies, is not asked again for each page. */
const NO_ANSWER_MS = 10_000;
const MOST_PEOPLE = 5000;

/** Who had nothing to accept, and until when that is believed. A policy itself is never kept. */
const clear = new Map<string, number>();

/** For tests. */
export const forgetClear = (): void => clear.clear();

function keepClear(key: string, ms: number): void {
  if (clear.size >= MOST_PEOPLE) {
    clear.clear();
  }
  clear.set(key, Date.now() + ms);
}

export type OpenPolicy = NonNullable<OpenCompanyPolicy['policy']> & { left: number };

/** Asked once for all parts of one page. */
const ask = cache(async (key: string): Promise<OpenPolicy | null> => {
  const answer = await readOpenPolicy().catch(() => null);
  if (!answer?.ok) {
    keepClear(key, NO_ANSWER_MS);
    return null;
  }
  const { policy, left } = answer.data;
  if (policy === null) {
    keepClear(key, NOTHING_OPEN_MS);
    return null;
  }
  return { ...policy, left };
});

/**
 * What this person has to accept before they go on, or null. A policy that cannot be read holds
 * nobody back: the person is let in, and nothing is recorded.
 */
export async function openPolicy({
  id,
  organisationId,
}: Pick<Me, 'id' | 'organisationId'>): Promise<OpenPolicy | null> {
  if (usesSample()) {
    return null;
  }
  const key = `${organisationId}:${id}`;
  return (clear.get(key) ?? 0) > Date.now() ? null : ask(key);
}
