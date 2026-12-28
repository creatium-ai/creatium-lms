'use client';

import { WebsiteBrandAnswer, WebsitePictures } from '@open-lms/contracts';
import { z, type ZodType } from 'zod';

const accountIssue = z.enum(['company_changed', 'company_closed', 'deactivated']);
const accountReply = z.object({ error: z.object({ code: accountIssue }) });
type SearchIssue = z.infer<typeof accountIssue>;
export type Proposal<T> =
  | { kind: 'ready'; value: T }
  | { kind: 'invalid' | 'busy' | 'refused' | 'signed_out' | 'failed' | SearchIssue };

function refusal(status: number, reply: unknown): Proposal<never> {
  const account = accountReply.safeParse(reply);
  if (account.success) {
    return { kind: account.data.error.code };
  }
  switch (status) {
    case 400:
    case 422:
      return { kind: 'invalid' };
    case 401:
      return { kind: 'signed_out' };
    case 403:
      return { kind: 'refused' };
    case 429:
      return { kind: 'busy' };
    default:
      return { kind: 'failed' };
  }
}

// Searches run outside the server action queue so Publish never waits for a slow website.
async function propose<T>(
  input: unknown,
  path: string,
  shape: ZodType<T>,
  signal?: AbortSignal,
): Promise<Proposal<T>> {
  try {
    const answer = await fetch(path, {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
      signal: AbortSignal.any([AbortSignal.timeout(30_000), ...(signal ? [signal] : [])]),
    });
    if (!answer.ok) {
      return refusal(answer.status, await answer.json().catch(() => null));
    }
    const value = shape.safeParse(await answer.json());
    return value.success ? { kind: 'ready', value: value.data } : { kind: 'failed' };
  } catch {
    return { kind: 'failed' };
  }
}

export function suggestBrand(
  input: unknown,
  signal?: AbortSignal,
): Promise<Proposal<WebsiteBrandAnswer>> {
  return propose(input, '/admin-api/website-brand', WebsiteBrandAnswer, signal);
}

export function suggestPictures(
  input: unknown,
  signal?: AbortSignal,
): Promise<Proposal<WebsitePictures>> {
  return propose(input, '/admin-api/website-pictures', WebsitePictures, signal);
}
