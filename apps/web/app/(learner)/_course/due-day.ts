import 'server-only';
import type { MyOutline } from '../../_api/my-outline';
import { loadPathDay } from '../_learning/paths';

/**
 * When a course has to be done: the API gives its own day, and a learning path that holds it can ask
 * for it sooner. A finished course shows no day, so its paths are not read.
 */
export async function dueDayOf(
  courseId: string,
  { dueAt, state }: Pick<MyOutline, 'dueAt' | 'state'>,
): Promise<string | null> {
  if (state === 'completed') {
    return dueAt;
  }
  const days = [dueAt, await loadPathDay(courseId)].filter((day) => day !== null);
  return days.sort()[0] ?? null;
}
