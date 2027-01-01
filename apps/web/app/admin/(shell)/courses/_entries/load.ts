import 'server-only';
import { CourseEntriesQuery, type CourseEntries } from '@open-lms/contracts';
import { fetchCourseEntries } from '../../../../_api/course-entries';
import type { Abilities } from '../_course/abilities';
import type { ModulesView } from '../_modules/load';

/** `page` is null when it could not be read, which the section says with a way to try again. */
export interface EntriesView {
  show: CourseEntriesQuery['show'];
  page: CourseEntries | null;
}

const hasCollection = (content: ModulesView): boolean =>
  content.kind === 'modules' &&
  content.modules.modules.some(({ items }) =>
    items.some((item) => item.content.kind === 'collection'),
  );

const read = (courseId: string, show: EntriesView['show']) =>
  fetchCourseEntries(courseId, CourseEntriesQuery.parse({ show }));

/**
 * What waits for a yes, or else what is in the list. Undefined for a course with no collection, and
 * for someone who may not see what people wrote: that needs the right to see progress too.
 */
export async function loadEntries(
  courseId: string,
  content: ModulesView,
  { manageCourses, readProgress }: Pick<Abilities, 'manageCourses' | 'readProgress'>,
): Promise<EntriesView | undefined> {
  if (!manageCourses || !readProgress || !hasCollection(content)) {
    return undefined;
  }
  const waiting = await read(courseId, 'waiting');
  if (waiting.ok && waiting.data.items.length > 0) {
    return { show: 'waiting', page: waiting.data };
  }
  const shown = await read(courseId, 'shown');
  return { show: 'shown', page: shown.ok ? shown.data : null };
}
