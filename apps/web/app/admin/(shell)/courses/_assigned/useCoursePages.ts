import { oneSpelling } from '@open-lms/contracts';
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

const date = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
const created = (course: CoursePick) => course.createdAt && date.format(new Date(course.createdAt));

function courseCode(id: string, matches: CoursePick[]) {
  for (let end = id.length; end >= 6; end--) {
    const part = (value: string) => value.slice(end - 6, end);
    if (new Set(matches.map((item) => part(item.id))).size === matches.length) {
      return part(id);
    }
  }
  return id;
}

function courseTitle(course: CoursePick, matches: CoursePick[]) {
  const { id, title } = course;
  if (matches.length === 1) {
    return title;
  }
  const day = created(course);
  if (day && matches.filter((item) => created(item) === day).length === 1) {
    return `${title} (created ${day})`;
  }
  return `${title} (ID ${courseCode(id, matches)})`;
}

/** Compare what people see, but retain the author's exact title on the pick. */
function distinguish(items: CoursePick[], originals: Iterable<CoursePick>) {
  const groups = new Map<string, CoursePick[]>();
  for (const course of originals) {
    const key = oneSpelling(course.title);
    const matches = groups.get(key) ?? [];
    matches.push(course);
    groups.set(key, matches);
  }
  return items.map((item) => {
    const matches = groups.get(oneSpelling(item.title)) ?? [item];
    return { ...item, title: courseTitle(item, matches) };
  });
}

/** Courses page by page, keeping each so the one picked can be named. `not` is left out. */
export function useCoursePages(
  not?: string,
  distinguishTitles = false,
): {
  loadPage: (request: RemotePageRequest) => Promise<RemotePage>;
  found: (id: string) => CoursePick | undefined;
} {
  const seen = useRef(new Map<string, CoursePick>());
  const starts = useRef(new Map<string, string>());
  const originals = useRef(new Map<string, CoursePick>());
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
    let items = answer.items.filter(({ id }) => id !== not);
    if (distinguishTitles) {
      items.forEach((item) => originals.current.set(item.id, item));
      // Keep the displayed title on the pick so the confirmation uses the same words.
      items = distinguish(items, originals.current.values());
    }
    items.forEach((course) => seen.current.set(course.id, course));
    return { options: items.map(optionOf), hasMore: answer.next !== null };
  };
  return { loadPage, found: (id) => seen.current.get(id) };
}
