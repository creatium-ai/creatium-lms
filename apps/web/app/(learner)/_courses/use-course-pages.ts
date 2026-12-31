'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { MyCourse, MyCourseList } from '../../_api/my-course';
import { notYetIn } from '../../_ui/not-yet-in';
import { fetchCourses } from '../_client/learner-api';

export interface CoursePages {
  /** The first page these rows grew from; a new one from the server starts the list again. */
  source: MyCourseList;
  items: readonly MyCourse[];
  cursor: string | null;
  status: 'idle' | 'loading' | 'failed';
  /** Where the page added last starts; -1 before any was added. */
  firstAdded: number;
  /** A focused Show more button is about to disappear without adding any rows. */
  focusAfterEmptyLast: boolean;
}

// The account or cursor is no longer valid for this list, so the server draws the page again.
const START_AGAIN = new Set(['unauthenticated', 'deactivated', 'validation_failed']);

const start = (source: MyCourseList): CoursePages => ({
  source,
  items: source.items,
  cursor: source.nextCursor,
  status: 'idle',
  firstAdded: -1,
  focusAfterEmptyLast: false,
});

function append(pages: CoursePages, page: MyCourseList, hasFocus: boolean): CoursePages {
  const fresh = notYetIn(pages.items, page.items, ({ enrolmentId }) => enrolmentId);
  return {
    ...pages,
    items: [...pages.items, ...fresh],
    cursor: page.nextCursor,
    status: 'idle',
    firstAdded: fresh.length > 0 ? pages.items.length : -1,
    focusAfterEmptyLast: fresh.length === 0 && page.nextCursor === null && hasFocus,
  };
}

/** A pagination request belongs to the first page that was current when it started. */
function usePendingPage(first: MyCourseList) {
  const pending = useRef<symbol | null>(null);
  useLayoutEffect(
    () => () => {
      pending.current = null;
    },
    [first],
  );
  return pending;
}

/** The courses shown so far, and "show more": one page at a time, by the API's cursor. */
export function useCoursePages(first: MyCourseList) {
  const router = useRouter();
  const [pages, setPages] = useState(() => start(first));
  const pending = usePendingPage(first);
  if (pages.source !== first) {
    setPages(start(first));
  }
  const { source, cursor } = pages;
  const more = useCallback(
    (button: HTMLButtonElement) => {
      if (pending.current !== null || cursor === null) {
        return;
      }
      const request = Symbol();
      pending.current = request;
      const set = (next: (now: CoursePages) => CoursePages) =>
        setPages((now) => (now.source === source ? next(now) : now));
      set((now) => ({ ...now, status: 'loading' }));
      void fetchCourses(cursor).then((result) => {
        if (pending.current !== request) {
          return;
        }
        pending.current = null;
        if (result.ok) {
          const hasFocus = document.activeElement === button;
          return set((now) => append(now, result.data, hasFocus));
        }
        if (START_AGAIN.has(result.failure.code)) {
          router.refresh();
          return set((now) => ({ ...now, status: 'idle' }));
        }
        return set((now) => ({ ...now, status: 'failed' }));
      });
    },
    [cursor, pending, router, source],
  );
  return { pages, more };
}
