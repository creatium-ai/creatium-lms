'use client';

import type { CourseCard } from '../_course/model';
import { CourseFoot } from './CourseFoot';
import type { CourseText } from './CourseGrid';
import type { ListView } from './load';
import { useCounts } from './useCounts';

export type TextOf = (course: CourseCard) => CourseText;

/** What each card of the list says, with its numbers once they are here. */
export function useCardText({ counts: asked }: Extract<ListView, { kind: 'courses' }>): TextOf {
  const counts = useCounts(asked);
  return (course) => ({
    note: <CourseFoot course={course} counts={counts.get(course.id)} />,
    titleLines: 2,
  });
}
