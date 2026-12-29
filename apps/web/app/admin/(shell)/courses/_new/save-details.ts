import { changeCourseAction } from '../_actions/actions';
import type { SaveResult } from '../_actions/change';
import { detailsOf, keepSeen } from './details-sent';
import { keyedTry } from './kept-course';
import type { CourseToSave } from './save-course';

/** Updates an existing draft using only what the author has had a chance to review. */
export async function sendDetails(id: string, course: CourseToSave): Promise<SaveResult> {
  const met = course.met.current;
  if (keyedTry(course.sent)) {
    course.markSent(course.values);
  }
  const input = detailsOf(course, met);
  const result = await changeCourseAction(id, { ...input, wasPublished: course.isLive }).catch(
    (): SaveResult => ({ kind: 'unreachable' }),
  );
  if (result.kind === 'saved' && met) {
    keepSeen(course, met, result.updatedAt);
  } else if (result.kind === 'category_moved' && met) {
    course.met.current = { ...met, initial: { ...met.initial, category: result.category } };
  }
  return result;
}
