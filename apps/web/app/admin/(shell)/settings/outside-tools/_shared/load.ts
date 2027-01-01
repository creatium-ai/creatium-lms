import 'server-only';
import type { LtiSharedCourse } from '@open-lms/contracts';
import { fetchSharedCourses } from '../../../../../_api/lti-shared';
import { problemOf, type ListProblem } from '../../../../_list/problem';

export type SharedView =
  { kind: 'list'; items: LtiSharedCourse[] } | { kind: 'problem'; problem: ListProblem };

export async function loadShared(): Promise<SharedView> {
  const answer = await fetchSharedCourses();
  return answer.ok
    ? { kind: 'list', items: answer.data.items }
    : { kind: 'problem', problem: problemOf(answer) };
}
