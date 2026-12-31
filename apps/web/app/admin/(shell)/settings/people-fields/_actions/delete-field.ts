import 'server-only';
import { OwnFieldParams, PeopleHash } from '@open-lms/contracts';
import { z } from 'zod';
import { deleteOwnField, fetchOwnFieldUse } from '../../../../../_api/own-fields';
import { changed, reasonOf, refused, type Refused } from './outcome';

/** How many people would lose something, and what stands for exactly them. */
export interface InUse {
  kind: 'people';
  people: number;
  peopleHash: string | null;
}
export type UseResult = InUse | Refused;
export type DeleteResult = { kind: 'deleted' } | InUse | Refused;

const Seen = z.strictObject({ revision: z.int().min(0), peopleHash: PeopleHash.optional() });

export async function askUse(rawId: unknown): Promise<UseResult> {
  const params = OwnFieldParams.safeParse({ id: rawId });
  if (!params.success) {
    return refused('failed');
  }
  const answer = await fetchOwnFieldUse(params.data.id);
  if (!answer.ok) {
    return reasonOf(answer);
  }
  const { people, peopleHash } = answer.data;
  return { kind: 'people', people, peopleHash };
}

/** Deletes a field as it was seen. When it is about other people by now, they are told instead. */
export async function deleteField(rawId: unknown, input: unknown): Promise<DeleteResult> {
  const params = OwnFieldParams.safeParse({ id: rawId });
  const seen = Seen.safeParse(input);
  if (!params.success || !seen.success) {
    return refused('failed');
  }
  const { id } = params.data;
  const answer = await deleteOwnField(id, seen.data);
  // Gone already is what was asked for, as after an answer that was lost.
  if (answer.ok || answer.kind === 'not_found') {
    changed('deleted', id);
    return { kind: 'deleted' };
  }
  return answer.kind === 'conflict' && answer.peopleHash ? askUse(id) : reasonOf(answer);
}
