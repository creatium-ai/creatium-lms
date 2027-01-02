'use client';

import type { CourseEntries, CourseEntriesQuery, CourseEntry } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { readEntries } from './actions';
import type { EntriesView } from './load';

type Show = CourseEntriesQuery['show'];

interface Asked {
  show: Show;
  search: string;
}
interface Listed extends Asked {
  rows: readonly CourseEntry[];
  next: string | null;
  failed: boolean;
  /** Whether this person lets entries in and takes them out, or only reads them. */
  canChange: boolean;
}

const listed = (asked: Asked, page: CourseEntries | null): Listed => ({
  ...asked,
  rows: page?.items ?? [],
  next: page?.nextCursor ?? null,
  failed: page === null,
  canChange: page?.canChange ?? false,
});

const withMore = (now: Listed, page: CourseEntries | null): Listed =>
  page
    ? { ...now, rows: [...now.rows, ...page.items], next: page.nextCursor, failed: false }
    : { ...now, failed: true };

const queryOf = ({ show, search }: Asked, cursor?: string): Partial<CourseEntriesQuery> => {
  const words = search.trim();
  return { show, ...(words && { search: words }), ...(cursor && { cursor }) };
};

/** The list as it is on screen: what waits or what is in, read again after each answer. */
export function useCourseEntries(courseId: string, first: EntriesView) {
  const [list, setList] = useState(() => listed({ show: first.show, search: '' }, first.page));
  const [busy, setBusy] = useState(false);
  // An answer for a list that was left meanwhile is not shown.
  const turns = useRef(0);
  // What was asked for last. The list on screen only follows once its answer is there.
  const last = useRef<Asked>({ show: first.show, search: '' });

  const read = async (asked: Asked, cursor?: string): Promise<void> => {
    last.current = asked;
    const turn = ++turns.current;
    setBusy(true);
    const page = await readEntries(courseId, queryOf(asked, cursor)).catch(() => null);
    if (turn === turns.current) {
      setBusy(false);
      setList((now) => (cursor ? withMore(now, page) : listed(asked, page)));
    }
  };
  const { next } = list;
  return {
    ...list,
    busy,
    choose: (to: Show) => read({ ...last.current, show: to }),
    find: (words: string) => read({ ...last.current, search: words }),
    again: () => read(last.current),
    more: () => (next === null ? undefined : read({ show: list.show, search: list.search }, next)),
  };
}
export type EntryList = ReturnType<typeof useCourseEntries>;
