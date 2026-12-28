import 'server-only';
import { fetchModules, hasNoModules } from '../../../../_api/course-modules';
import { shownId } from './found';

export interface Shown {
  /** The id of the package a course plays, null for none. Left out when an older API does not say. */
  shown?: string | null;
  /** It could not be read, so nobody knows what an upload would replace. */
  isUnread: boolean;
}

export async function loadShown(courseId: string): Promise<Shown> {
  const answer = await fetchModules(courseId);
  if (!answer.ok) {
    return { isUnread: !hasNoModules(answer) };
  }
  const { modules } = answer.data;
  const shown = modules.length === 0 ? null : shownId(modules[0]?.items[0]);
  return { shown, isUnread: false };
}
