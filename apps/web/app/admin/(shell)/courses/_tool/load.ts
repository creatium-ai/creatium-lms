import 'server-only';
import type { LtiToolChoices } from '@open-lms/contracts';
import type { Course } from '../../../../_api/course-shape';
import { fetchToolChoices } from '../../../../_api/lti-tools';
import { loadMe } from '../../../../_api/me';
import { decidePage } from '../../../_guard/decide';
import { problemOf, type ListProblem } from '../../../_list/problem';
import { entryByKey } from '../../../_menu/menu';

export type ToolChoice = LtiToolChoices['items'][number];
export type ToolChoicesView =
  /** `isOff`: this server opens no tools now. The list then only names those in a course. */
  { kind: 'list'; tools: ToolChoice[]; isOff?: true } | { kind: 'problem'; problem: ListProblem };

/** The tools a course author can choose from, by name. */
export async function loadToolChoices(): Promise<ToolChoicesView> {
  const answer = await fetchToolChoices();
  if (!answer.ok) {
    return { kind: 'problem', problem: problemOf(answer) };
  }
  const { items: tools, isOff } = answer.data;
  return { kind: 'list', tools, ...(isOff && { isOff }) };
}

/**
 * `none`: there are no tools yet. `settings` is where to add one, for who may do that. `off`: a new
 * lesson cannot open one now.
 */
export type LessonTools =
  ToolChoicesView | { kind: 'none'; settings: string | null } | { kind: 'off' };

/** The same for a lesson, with what to do when there are none. */
export async function loadLessonTools(): Promise<LessonTools> {
  const view = await loadToolChoices();
  if (view.kind === 'problem' || view.isOff || view.tools.length > 0) {
    return view;
  }
  const entry = entryByKey('outside-tools');
  const isAllowed = decidePage(await loadMe(), entry).kind === 'allow';
  return { kind: 'none', settings: isAllowed ? entry.path : null };
}

/** What a course could open instead of its outside tool. Nothing for a course that opens none. */
export const loadOtherTools = async ({ content }: Course): Promise<ToolChoicesView | undefined> =>
  content?.kind === 'lti' ? loadToolChoices() : undefined;
