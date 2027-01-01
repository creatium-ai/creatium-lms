'use server';

import { AcceptPolicyBody, CompanyPolicyParams } from '@open-lms/contracts';
import { acceptPolicy, readPolicyText } from '../_api/company-policies';
import type { PolicyWords } from './PolicyContent';

/** `changed`: there is a newer version, or it need not be accepted any more. */
export type AcceptAnswer = 'accepted' | 'changed' | 'failed';

// Server actions, so Next.js checks that a call comes from this site before it runs.
export async function acceptPolicyAction(id: unknown, version: unknown): Promise<AcceptAnswer> {
  const params = CompanyPolicyParams.safeParse({ id });
  const body = AcceptPolicyBody.safeParse({ version });
  if (!params.success || !body.success) {
    return 'failed';
  }
  const answer = await acceptPolicy(params.data.id, body.data.version);
  if (answer.ok) {
    return 'accepted';
  }
  const { code, paths } = answer.failure;
  const isGone = code === 'not_found';
  return isGone || (code === 'conflict' && paths?.includes('body.version')) ? 'changed' : 'failed';
}

/** The words of a policy, once somebody opens it. Null: they could not be read. */
export async function readPolicyAction(id: unknown): Promise<PolicyWords | null> {
  const params = CompanyPolicyParams.safeParse({ id });
  if (!params.success) {
    return null;
  }
  const answer = await readPolicyText(params.data.id);
  return answer.ok ? answer.data.content : null;
}
