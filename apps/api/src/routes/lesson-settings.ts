import type { Course } from '@open-lms/contracts';
import type { CourseRow, ModuleTotals, MyCourse } from '@open-lms/db';

/** What a course says of its lessons. The layout is left out where it is the usual one. */
export const toLessonSettings = (
  { inOrder, outlineLayout }: CourseRow,
  moduleCounts: ModuleTotals | undefined,
): Pick<Course, 'moduleCounts' | 'inOrder' | 'outlineLayout'> => ({
  ...(moduleCounts ? { moduleCounts } : {}),
  inOrder,
  ...(outlineLayout === 'modules' ? {} : { outlineLayout }),
});

/** Only the outline of a course says how it is laid out, not a list of courses. */
export const withoutLayout = ({
  outlineLayout: _layout,
  ...course
}: MyCourse['course']): Omit<MyCourse['course'], 'outlineLayout'> => course;
