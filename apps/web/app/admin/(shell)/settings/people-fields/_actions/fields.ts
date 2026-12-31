import 'server-only';
import { NewOwnFieldBody, OwnFieldOrderBody, type OwnFieldList } from '@open-lms/contracts';
import { createOwnField, orderOwnFields } from '../../../../../_api/own-fields';
import { changed, reasonOf, refused, type Refused } from './outcome';

export type AddResult = { kind: 'added'; name: string } | Refused;
export type OrderResult = { kind: 'ordered'; list: OwnFieldList } | Refused;

export async function addField(input: unknown): Promise<AddResult> {
  const body = NewOwnFieldBody.safeParse(input);
  if (!body.success) {
    return refused('failed');
  }
  const answer = await createOwnField(body.data);
  if (!answer.ok) {
    return reasonOf(answer);
  }
  const { id, name } = answer.data;
  changed('added', id);
  return { kind: 'added', name };
}

export async function orderFields(input: unknown): Promise<OrderResult> {
  const body = OwnFieldOrderBody.safeParse(input);
  if (!body.success) {
    return refused('failed');
  }
  const answer = await orderOwnFields(body.data);
  if (!answer.ok) {
    return reasonOf(answer);
  }
  changed('ordered', 'all');
  return { kind: 'ordered', list: answer.data };
}
