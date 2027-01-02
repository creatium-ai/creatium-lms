import 'server-only';
import { fetchLessonAddons } from '../../../../_api/lti-addons';
import type { LessonAddon } from './LessonAddons';

/** Without the list, a lesson of an add-on is still there as one of an outside tool. */
export async function loadLessonAddons(): Promise<LessonAddon[]> {
  const answer = await fetchLessonAddons();
  return answer.ok ? answer.data.items : [];
}
