import type { CourseCard } from '../../_home/model';

/** How far a course is, in a word or two. */
export function courseWords({ state, percent }: Pick<CourseCard, 'state' | 'percent'>): string {
  if (state === 'completed') {
    return 'Done';
  }
  return state === 'not_started' ? 'Not started' : `${percent ?? 0}% done`;
}
