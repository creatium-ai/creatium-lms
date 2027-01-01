import { useRouter } from 'next/navigation';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { notYetIn } from '../../_ui/not-yet-in';
import type { ClientResult } from '../_client/learner-api';

/** A page of a list, as the API gives it. */
export interface ListPage<T> {
  items: readonly T[];
  nextCursor: string | null;
}

export interface ListPages<T> {
  /** The first page these rows grew from; a new one from the server starts the list again. */
  source: ListPage<T>;
  items: readonly T[];
  cursor: string | null;
  status: 'idle' | 'loading' | 'failed';
  /** Where the page added last starts; -1 before any was added. */
  firstAdded: number;
  /** A focused Show more button is about to disappear without adding any rows. */
  focusAfterEmptyLast: boolean;
}

/** How a list is read on. */
export interface PagedList<T> {
  read: (cursor: string) => Promise<ClientResult<ListPage<T>>>;
  keyOf: (row: T) => string;
}

// The account or cursor is no longer valid for this list, so the server draws the page again.
const START_AGAIN = new Set(['unauthenticated', 'deactivated', 'validation_failed']);

const start = <T>(source: ListPage<T>, shown = source): ListPages<T> => ({
  source,
  items: shown.items,
  cursor: shown.nextCursor,
  status: 'idle',
  firstAdded: -1,
  focusAfterEmptyLast: false,
});

function append<T>(
  pages: ListPages<T>,
  page: ListPage<T>,
  keyOf: PagedList<T>['keyOf'],
  hasFocus: boolean,
) {
  const fresh = notYetIn(pages.items, page.items, keyOf);
  return {
    ...pages,
    items: [...pages.items, ...fresh],
    cursor: page.nextCursor,
    status: 'idle',
    firstAdded: fresh.length > 0 ? pages.items.length : -1,
    focusAfterEmptyLast: fresh.length === 0 && page.nextCursor === null && hasFocus,
  } satisfies ListPages<T>;
}

/** A pagination request belongs to the first page that was current when it started. */
function usePendingPage(first: object) {
  const pending = useRef<symbol | null>(null);
  useLayoutEffect(
    () => () => {
      pending.current = null;
    },
    [first],
  );
  return pending;
}

const isOver = <T>(result: ClientResult<ListPage<T>>): boolean =>
  !result.ok && START_AGAIN.has(result.failure.code);

const failed = <T>(pages: ListPages<T>, result: ClientResult<ListPage<T>>): ListPages<T> => ({
  ...pages,
  status: isOver(result) ? 'idle' : 'failed',
});

/**
 * The rows shown so far, and "show more": one page at a time, by the API's cursor. `shown` is what
 * was read of the same list before, when the browser comes back to it.
 */
export function useListPages<T>(
  first: ListPage<T>,
  { read, keyOf }: PagedList<T>,
  shown?: ListPage<T>,
) {
  const router = useRouter();
  const [pages, setPages] = useState(() => start(first, shown));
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
      const set = (next: (now: ListPages<T>) => ListPages<T>) =>
        setPages((now) => (now.source === source ? next(now) : now));
      set((now) => ({ ...now, status: 'loading' }));
      void read(cursor).then((result) => {
        if (pending.current !== request) {
          return;
        }
        pending.current = null;
        if (isOver(result)) {
          router.refresh();
        }
        const hasFocus = document.activeElement === button;
        set((now) => (result.ok ? append(now, result.data, keyOf, hasFocus) : failed(now, result)));
      });
    },
    [cursor, keyOf, pending, read, router, source],
  );
  return { pages, more };
}
