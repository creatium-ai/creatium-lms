import 'server-only';
import type { OwnFieldList } from '@open-lms/contracts';
import { fetchOwnFields } from '../../../../../_api/own-fields';
import { problemOf, type ListProblem } from '../../../../_list/problem';

export type FieldsView =
  { kind: 'list'; list: OwnFieldList } | { kind: 'problem'; problem: ListProblem };

export async function loadFields(): Promise<FieldsView> {
  const answer = await fetchOwnFields();
  return answer.ok
    ? { kind: 'list', list: answer.data }
    : { kind: 'problem', problem: problemOf(answer) };
}
