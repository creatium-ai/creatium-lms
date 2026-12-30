import type { RemotePage, RemotePageRequest, SelectOption } from '@open-lms/maker-ui';
import { useRef } from 'react';
import { findCoursesAction } from '../_actions/actions';
import type { CoursePick } from '../_actions/find-courses';
import { ASSIGN_COPY as C } from './assign-copy';

const optionOf = ({ id, title, published }: CoursePick): SelectOption => ({
  value: id,
  label: title,
  description: published ? undefined : C.draft,
});

/** Courses page by page, keeping each so the one picked can be named. `not` is left out. */
export function useCoursePages(not?: string): {
  loadPage: (request: RemotePageRequest) => Promise<RemotePage>;
  found: (id: string) => CoursePick | undefined;
} {
  const seen = useRef(new Map<string, CoursePick>());
  const starts = useRef(new Map<string, string>());
  const loadPage = async ({ query, page, signal }: RemotePageRequest): Promise<RemotePage> => {
    const after = page > 1 ? (starts.current.get(`${page}:${query}`) ?? null) : null;
    const answer = await findCoursesAction(query, after);
    signal.throwIfAborted();
    if (answer.kind === 'failed') {
      throw new Error('search failed');
    }
    if (answer.next !== null) {
      starts.current.set(`${page + 1}:${query}`, answer.next);
    }
    const items = answer.items.filter(({ id }) => id !== not);
    items.forEach((course) => seen.current.set(course.id, course));
    return { options: items.map(optionOf), hasMore: answer.next !== null };
  };
  return { loadPage, found: (id) => seen.current.get(id) };
}
