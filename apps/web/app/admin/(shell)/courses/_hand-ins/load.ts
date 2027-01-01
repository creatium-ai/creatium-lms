import 'server-only';
import { HandInsQuery, type CourseHandIns } from '@open-lms/contracts';
import { fetchHandIns } from '../../../../_api/hand-ins';
import type { ModulesView } from '../_modules/load';

/** `null`: the first page could not be read, which the section says with a way to try again. */
export type HandInsView = CourseHandIns | null;

/** The work that waits in a course, or undefined where the course has no assignment. */
export async function loadHandIns(courseId: string): Promise<HandInsView | undefined> {
  const found = await fetchHandIns(courseId, HandInsQuery.parse({}));
  if (!found.ok) {
    // The rest of the page says what is wrong with a course or a sign-in that is gone.
    return found.kind === 'error' || found.kind === 'unavailable' ? null : undefined;
  }
  return found.data.assignments > 0 ? found.data : undefined;
}

export const hasAssignment = (content: ModulesView): boolean =>
  content.kind === 'modules' &&
  content.modules.modules.some(({ items }) =>
    items.some((item) => item.content.kind === 'assignment'),
  );
