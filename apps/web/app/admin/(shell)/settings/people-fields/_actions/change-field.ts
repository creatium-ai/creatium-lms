import 'server-only';
import {
  OwnFieldChangesBody,
  OwnFieldParams,
  type OwnField,
  type OwnFieldUse,
} from '@open-lms/contracts';
import type { ApiFailure } from '../../../../../_api/admin-call';
import { changeOwnField, fetchOwnFields, fetchOwnFieldUse } from '../../../../../_api/own-fields';
import { changed, reasonOf, refused, type Refused } from './outcome';

export type ChangeResult =
  | { kind: 'changed'; name: string }
  /** People have choices that are left out. Nothing was saved. */
  | { kind: 'people'; lost: OwnFieldUse['options']; peopleHash: string }
  /** Somebody else changed it. `field`: as it is now, or null when it cannot be read. */
  | { kind: 'moved'; field: OwnField | null }
  | Refused;

/** How many people have each choice that is left out. None when it cannot be read just now. */
async function lostBy(id: string, { options = [] }: OwnFieldChangesBody) {
  const use = await fetchOwnFieldUse(id);
  const kept = new Set(options.map((one) => one.id));
  return use.ok ? use.data.options.filter((one) => !kept.has(one.id)) : [];
}

async function asItIsNow(id: string): Promise<ChangeResult> {
  const answer = await fetchOwnFields();
  if (!answer.ok) {
    return { kind: 'moved', field: null };
  }
  const field = answer.data.items.find((one) => one.id === id);
  return field ? { kind: 'moved', field } : refused('gone');
}

async function whyNot(
  id: string,
  body: OwnFieldChangesBody,
  failure: ApiFailure,
): Promise<ChangeResult> {
  if (failure.kind === 'conflict' && failure.peopleHash) {
    return { kind: 'people', lost: await lostBy(id, body), peopleHash: failure.peopleHash };
  }
  const why = reasonOf(failure);
  return why.reason === 'moved' ? asItIsNow(id) : why;
}

export async function changeField(rawId: unknown, input: unknown): Promise<ChangeResult> {
  const params = OwnFieldParams.safeParse({ id: rawId });
  const body = OwnFieldChangesBody.safeParse(input);
  if (!params.success || !body.success) {
    return refused('failed');
  }
  const { id } = params.data;
  const answer = await changeOwnField(id, body.data);
  if (!answer.ok) {
    return whyNot(id, body.data, answer);
  }
  changed('changed', id);
  return { kind: 'changed', name: answer.data.name };
}
