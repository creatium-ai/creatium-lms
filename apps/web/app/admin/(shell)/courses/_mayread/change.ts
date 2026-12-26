import 'server-only';
import { ContextField, ContextPolicyParams } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { ApiFailure } from '../../../../_api/admin-call';
import { fetchContextPolicy, saveContextPolicy } from '../../../../_api/context-policy';
import { untilNewest } from '../../../_form/until-newest';
import { coursePath } from '../_course/model';

export type Refusal =
  | { kind: 'signed_out' }
  /** The person may no longer do this. */
  | { kind: 'forbidden' }
  /** No clear answer came, so the change may or may not have been saved. */
  | { kind: 'unsure' }
  | { kind: 'failed'; requestId: string | null };
/** `allowed` is the whole list as stored now, which others may have changed too. */
export type ChangeResult = { kind: 'saved'; allowed: ContextField[] } | Refusal;

const Input = z.strictObject({
  itemId: ContextPolicyParams.shape.itemId,
  field: ContextField,
  allow: z.boolean(),
});
const FAILED: Refusal = { kind: 'failed', requestId: null };

function refusalOf(failure: ApiFailure): Refusal {
  switch (failure.kind) {
    case 'signed_out':
    case 'account':
      return { kind: 'signed_out' };
    case 'forbidden':
      return { kind: 'forbidden' };
    case 'error':
      return { kind: 'failed', requestId: failure.requestId };
    default:
      return FAILED;
  }
}

const maybeSaved = (failure: ApiFailure): boolean =>
  failure.kind === 'unreadable' || (failure.kind === 'unavailable' && failure.reason === 'network');

/** Puts the change on the list as it is now. Not read: nothing was sent then. */
async function changeNow({ itemId, field, allow }: z.infer<typeof Input>) {
  const current = await fetchContextPolicy(itemId);
  if (!current.ok) {
    return { notRead: current };
  }
  const { allowedFields: now } = current.data;
  const others = now.filter((name) => name !== field);
  const allowedFields = allow ? [...others, field] : others;
  return saveContextPolicy(itemId, { allowedFields, was: { allowedFields: now } });
}

/**
 * Allows or stops one field. The API replaces the whole list, so the list is read again first:
 * a page left open cannot bring back what someone else has turned off since. It takes the new list
 * only while the one that was read is still there; else the change goes on the newer one.
 */
export async function changeField(input: unknown): Promise<ChangeResult> {
  const given = Input.safeParse(input);
  if (!given.success) {
    return FAILED;
  }
  const saved = await untilNewest(['allowedFields'], () => changeNow(given.data));
  if ('notRead' in saved) {
    return refusalOf(saved.notRead);
  }
  if (!saved.ok) {
    return maybeSaved(saved) ? { kind: 'unsure' } : refusalOf(saved);
  }
  revalidatePath(coursePath(given.data.itemId), 'layout');
  return { kind: 'saved', allowed: saved.data.allowedFields };
}
