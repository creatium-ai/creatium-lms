import type { RemotePage, RemotePageRequest } from '@open-lms/maker-ui';
import { useRef } from 'react';
import { COURSES_PATH, FORM } from '../_copy';
import type { CourseOption, CoursesFound } from '../_state/courses';

/** The choice that takes the course away. */
export const EVERY_COURSE = 'all';

/** The courses this person may report on, page by page, each kept so the one picked has a title. */
export function useCourseChoices(): {
  loadPage: (request: RemotePageRequest) => Promise<RemotePage>;
  found: (id: string) => CourseOption | undefined;
} {
  const cursors = useRef(new Map<string, string | null>());
  const seen = useRef(new Map<string, CourseOption>());
  const loadPage = async ({ query, page, signal }: RemotePageRequest): Promise<RemotePage> => {
    const after = page === 1 ? null : (cursors.current.get(`${page}:${query}`) ?? null);
    const params = new URLSearchParams({ q: query, ...(after === null ? {} : { after }) });
    const answer = await fetch(`${COURSES_PATH}?${params}`, { signal });
    const found = answer.ok ? ((await answer.json()) as CoursesFound) : null;
    if (found?.kind !== 'found') {
      throw new Error('search failed');
    }
    cursors.current.set(`${page + 1}:${query}`, found.next);
    found.courses.forEach((course) => seen.current.set(course.id, course));
    const isFirst = page === 1 && query.trim() === '';
    const every = isFirst ? [{ value: EVERY_COURSE, label: FORM.everyCourse }] : [];
    const options = found.courses.map(({ id, title }) => ({ value: id, label: title }));
    return { options: [...every, ...options], hasMore: found.next !== null };
  };
  return { loadPage, found: (id) => seen.current.get(id) };
}
