import 'server-only';
import type { LtiToolChoices } from '@open-lms/contracts';
import type { Course } from '../../../../_api/course-shape';
import { fetchToolChoices } from '../../../../_api/lti-tools';
import { problemOf, type ListProblem } from '../../../_list/problem';

export type ToolChoice = LtiToolChoices['items'][number];
export type ToolChoicesView =
  { kind: 'list'; tools: ToolChoice[] } | { kind: 'problem'; problem: ListProblem };

/** The tools a course author can choose from, by name. */
export async function loadToolChoices(): Promise<ToolChoicesView> {
  const answer = await fetchToolChoices();
  return answer.ok
    ? { kind: 'list', tools: answer.data.items }
    : { kind: 'problem', problem: problemOf(answer) };
}

/** What a course could open instead of its outside tool. Nothing for a course that opens none. */
export const loadOtherTools = async ({ content }: Course): Promise<ToolChoicesView | undefined> =>
  content?.kind === 'lti' ? loadToolChoices() : undefined;
