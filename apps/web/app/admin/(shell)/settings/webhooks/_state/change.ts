import 'server-only';
import {
  NewWebhookBody,
  WebhookEventsBody,
  WebhookParams,
  WebhookSeen,
  type WebhookDelivery,
} from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import type { ApiFailure, ApiResult } from '../../../../../_api/admin-call';
import {
  changeWebhook,
  createWebhook,
  removeWebhook,
  renewWebhookSecret,
  testWebhook,
} from '../../../../../_api/webhooks';
import { ADD, WEBHOOKS_PATH, type WebhookReason } from '../_copy';

export interface Refused {
  kind: 'refused';
  reason: WebhookReason;
  /** The API's reference for an error, for support. */
  requestId: string | null;
}
export type AddResult =
  | { kind: 'added'; secret: string }
  /** What is wrong with the address. */
  | { kind: 'invalid'; message: string }
  | Refused;
export type ChangeResult = { kind: 'changed' } | Refused;
export type SecretResult = { kind: 'renewed'; secret: string } | Refused;
export type RemoveResult = { kind: 'removed' } | Refused;
export type TestResult = { kind: 'tested'; delivery: WebhookDelivery } | Refused;

const refused = (reason: WebhookReason, requestId: string | null = null): Refused => ({
  kind: 'refused',
  reason,
  requestId,
});
const FAILED = refused('failed');

const REASONS: Readonly<Record<ApiFailure['kind'], WebhookReason>> = {
  signed_out: 'signed_out',
  account: 'signed_out',
  forbidden: 'not_allowed',
  not_found: 'gone',
  conflict: 'failed',
  invalid: 'failed',
  too_broad: 'failed',
  unavailable: 'unreachable',
  // The API said yes, so the change may have been made.
  unreadable: 'unreachable',
  error: 'failed',
};
const CONFLICTS: Readonly<Record<string, WebhookReason>> = {
  url: 'duplicate',
  limit: 'full',
  revision: 'moved',
  toolId: 'no_tool',
  directoryIds: 'no_directory',
  tests: 'tests',
  CONNECTOR_SECRETS_KEY: 'needs_key',
};

function whyNot(failure: ApiFailure): Refused {
  const paths = failure.kind === 'conflict' ? (failure.paths ?? []) : [];
  const [named] = paths.flatMap((path) => CONFLICTS[path] ?? []);
  const requestId = failure.kind === 'error' ? failure.requestId : null;
  return refused(named ?? REASONS[failure.kind], requestId);
}

/** What the API said, once it did; the page is then read again. */
function made<T, R>(answer: ApiResult<T>, result: (data: T) => R): R | Refused {
  revalidatePath(WEBHOOKS_PATH);
  return answer.ok ? result(answer.data) : whyNot(answer);
}

export async function addOne(input: unknown): Promise<AddResult> {
  const body = NewWebhookBody.safeParse(input);
  if (!body.success) {
    return { kind: 'invalid', message: ADD.invalid };
  }
  const answer = await createWebhook(body.data);
  if (!answer.ok && answer.kind === 'invalid') {
    return { kind: 'invalid', message: ADD.notReached };
  }
  return made(answer, ({ secret }) => ({ kind: 'added', secret }));
}

export async function changeOne(id: unknown, input: unknown): Promise<ChangeResult> {
  const params = WebhookParams.safeParse({ id });
  const body = WebhookEventsBody.safeParse(input);
  if (!params.success || !body.success) {
    return FAILED;
  }
  return made(await changeWebhook(params.data.id, body.data), () => ({ kind: 'changed' }));
}

export async function renewOne(id: unknown, input: unknown): Promise<SecretResult> {
  const params = WebhookParams.safeParse({ id });
  const seen = WebhookSeen.safeParse(input);
  if (!params.success || !seen.success) {
    return FAILED;
  }
  const answer = await renewWebhookSecret(params.data.id, seen.data);
  return made(answer, ({ secret }) => ({ kind: 'renewed', secret }));
}

export async function removeOne(id: unknown): Promise<RemoveResult> {
  const params = WebhookParams.safeParse({ id });
  return params.success
    ? made(await removeWebhook(params.data.id), () => ({ kind: 'removed' }))
    : FAILED;
}

export async function testOne(id: unknown): Promise<TestResult> {
  const params = WebhookParams.safeParse({ id });
  return params.success
    ? made(await testWebhook(params.data.id), (delivery) => ({ kind: 'tested', delivery }))
    : FAILED;
}
