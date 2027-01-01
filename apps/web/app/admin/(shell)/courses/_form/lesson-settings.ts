import type { Course } from '../../../../_api/course-shape';
import type { FormValues } from './course-form';

type Settings = Partial<Pick<Course, 'inOrder' | 'outlineLayout' | 'moduleCounts'>>;

/** Only a course of modules has lessons to order and lay out. An older server tells no order. */
export const lessonSettingsOf = ({
  inOrder,
  outlineLayout = 'modules',
  moduleCounts,
}: Settings): Pick<FormValues, 'inOrder' | 'outlineLayout'> =>
  moduleCounts ? { ...(inOrder !== undefined && { inOrder }), outlineLayout } : {};
