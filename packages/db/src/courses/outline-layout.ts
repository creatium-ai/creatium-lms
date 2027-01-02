import { type courses } from '../schema.js';

type CourseLayout = Pick<typeof courses.$inferSelect, 'hasModules' | 'outlineLayout'>;

/** Left out where learners see what they always did. */
export const layoutOf = ({
  hasModules,
  outlineLayout,
}: CourseLayout): Partial<Pick<CourseLayout, 'outlineLayout'>> =>
  hasModules && outlineLayout !== 'modules' ? { outlineLayout } : {};
