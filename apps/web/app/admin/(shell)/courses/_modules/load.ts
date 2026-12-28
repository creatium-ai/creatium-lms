import 'server-only';
import { fetchModules, hasNoModules } from '../../../../_api/course-modules';
import type { Course, CourseModules } from '../../../../_api/course-shape';
import { problemOf, type ListProblem } from '../../../_list/problem';

export type ModulesView =
  | { kind: 'modules'; modules: CourseModules }
  /** The course is one part, and nothing says more about it than the course itself. */
  | { kind: 'whole' }
  | { kind: 'problem'; problem: ListProblem };

const OTHER = { kind: 'error', requestId: null } as const;

/** What a course is made of, or why that cannot be shown. */
export async function loadModules({
  id,
  moduleCounts,
}: Pick<Course, 'id' | 'moduleCounts'>): Promise<ModulesView> {
  const answer = await fetchModules(id);
  if (answer.ok) {
    return { kind: 'modules', modules: answer.data };
  }
  // Where an older API has no modules, a course that was never divided says all there is itself.
  if (moduleCounts === undefined && hasNoModules(answer)) {
    return { kind: 'whole' };
  }
  // These are answers to a save, never to a read.
  const isOther =
    answer.kind === 'modules_changed' ||
    answer.kind === 'published_meanwhile' ||
    answer.kind === 'not_in_library' ||
    answer.kind === 'tools_off';
  return { kind: 'problem', problem: isOther ? OTHER : problemOf(answer) };
}
