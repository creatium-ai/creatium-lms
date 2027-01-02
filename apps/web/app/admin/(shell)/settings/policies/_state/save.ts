import 'server-only';
import {
  CompanyPolicyChangesBody,
  CompanyPolicyParams,
  CompanyPolicySeen,
  NewCompanyPolicyBody,
  StopPolicyBody,
  type CompanyPolicy,
} from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import type { ApiFailure, ApiResult } from '../../../../../_api/admin-call';
import {
  changePolicy,
  createPolicy,
  deletePolicyDraft,
  stopPolicy as sendStop,
} from '../../../../../_api/company-policies';
import { forgetClear } from '../../../../../_policies/open-policy';
import { POLICIES_PATH } from '../_copy';
import type { PolicyReason } from '../_reasons';

export interface Refused {
  kind: 'refused';
  reason: PolicyReason;
  /** The API's reference for an error, for support. */
  requestId: string | null;
}

const refused = (reason: PolicyReason, requestId: string | null = null): Refused => ({
  kind: 'refused',
  reason,
  requestId,
});

const REASONS: Readonly<Record<ApiFailure['kind'], PolicyReason>> = {
  signed_out: 'signed_out',
  account: 'signed_out',
  forbidden: 'not_allowed',
  not_found: 'gone',
  conflict: 'busy',
  invalid: 'failed',
  too_broad: 'failed',
  unavailable: 'unreachable',
  // The API said yes, so the change may have been made.
  unreadable: 'unreachable',
  error: 'failed',
};
const CONFLICTS: Readonly<Record<string, PolicyReason>> = {
  limit: 'full',
  'body.revision': 'moved',
  'body.key': 'made_otherwise',
  version: 'published',
  stoppedAt: 'stopped',
};

function whyNot(failure: ApiFailure): Refused {
  const paths = 'paths' in failure ? (failure.paths ?? []) : [];
  const named = failure.kind === 'conflict' ? paths.flatMap((path) => CONFLICTS[path] ?? []) : [];
  const requestId = failure.kind === 'error' ? failure.requestId : null;
  return refused(named[0] ?? REASONS[failure.kind], requestId);
}

function send(id: unknown, input: unknown): Promise<ApiResult<CompanyPolicy>> | null {
  if (id === null) {
    const body = NewCompanyPolicyBody.safeParse(input);
    return body.success ? createPolicy(body.data) : null;
  }
  const params = CompanyPolicyParams.safeParse({ id });
  const body = CompanyPolicyChangesBody.safeParse(input);
  return params.success && body.success ? changePolicy(params.data.id, body.data) : null;
}

/** Makes a policy, without an `id`, or changes one. */
export async function savePolicy(
  id: unknown,
  input: unknown,
): Promise<{ kind: 'saved'; policy: CompanyPolicy } | Refused> {
  const answer = await send(id, input);
  if (answer === null) {
    return refused('failed');
  }
  if (!answer.ok) {
    return whyNot(answer);
  }
  // On this server everybody is asked from the next page on.
  forgetClear();
  revalidatePath(POLICIES_PATH);
  return { kind: 'saved', policy: answer.data };
}

/** Deletes a draft as it was shown. */
export async function deleteDraft(
  id: unknown,
  revision: unknown,
): Promise<{ kind: 'deleted' } | Refused> {
  const params = CompanyPolicyParams.safeParse({ id });
  const seen = CompanyPolicySeen.safeParse({ revision: String(revision) });
  if (!params.success || !seen.success) {
    return refused('failed');
  }
  const answer = await deletePolicyDraft(params.data.id, seen.data.revision);
  if (!answer.ok) {
    return whyNot(answer);
  }
  revalidatePath(POLICIES_PATH);
  return { kind: 'deleted' };
}

/** Stops using a published policy as it was shown. Doing it twice does it once. */
export async function stopPolicy(
  id: unknown,
  revision: unknown,
): Promise<{ kind: 'stopped'; policy: CompanyPolicy } | Refused> {
  const params = CompanyPolicyParams.safeParse({ id });
  const seen = StopPolicyBody.safeParse({ revision });
  if (!params.success || !seen.success) {
    return refused('failed');
  }
  const answer = await sendStop(params.data.id, seen.data.revision);
  if (!answer.ok) {
    return whyNot(answer);
  }
  revalidatePath(POLICIES_PATH);
  return { kind: 'stopped', policy: answer.data };
}
