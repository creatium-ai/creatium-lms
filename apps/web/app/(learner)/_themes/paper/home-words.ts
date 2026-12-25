import { addedText } from '../../_courses/course-row';
import type { CourseCard } from '../../_home/model';

type Standing = Pick<CourseCard, 'state' | 'percent' | 'added'>;

/** How far a course is, in a word or two. */
export function courseWords({ state, percent, added = 0 }: Standing): string {
  if (added > 0) {
    return addedText(added);
  }
  if (state === 'completed') {
    return 'Done';
  }
  return state === 'not_started' ? 'Not started' : `${percent ?? 0}% done`;
}
