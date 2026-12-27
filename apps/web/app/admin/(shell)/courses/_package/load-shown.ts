import 'server-only';
import { fetchModules } from '../../../../_api/course-modules';
import { shownId } from './found';

/** The id of the package a course plays, null for none. Undefined when that cannot be told. */
export async function loadShown(courseId: string): Promise<string | null | undefined> {
  const answer = await fetchModules(courseId);
  if (!answer.ok) {
    return undefined;
  }
  const { modules } = answer.data;
  return modules.length === 0 ? null : shownId(modules[0]?.items[0]);
}
