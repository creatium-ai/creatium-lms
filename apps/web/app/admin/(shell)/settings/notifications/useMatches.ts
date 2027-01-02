import type { NotificationPeople } from '@open-lms/contracts';
import { useEffect, useRef, useState } from 'react';
import { isFocusLost } from '../../../_ui/focus-lost';
import { peopleAction } from './audience-actions';
import type { Filter } from './Filters';

const first: string[] = [];

/** Move to the new page unless the admin has already focused another control. */
function focusPage(results: HTMLDivElement | null, origin: Element | null) {
  if (isFocusLost() || document.activeElement === origin) {
    results?.focus();
  }
}

export function useMatches() {
  const [filter, set] = useState<Filter>({});
  const [trail, move] = useState(first);
  const [page, show] = useState<NotificationPeople | null>();
  const results = useRef<HTMLDivElement>(null);
  const paging = useRef<{ origin: Element | null } | null>(null);
  useEffect(() => {
    if (paging.current && page !== undefined) {
      const { origin } = paging.current;
      paging.current = null;
      focusPage(results.current, origin);
    }
  }, [page]);
  useEffect(() => {
    let live = true;
    const load = () =>
      peopleAction({ ...filter, limit: 25, cursor: trail.at(-1), matches: 'count' })
        .catch(() => null)
        .then((result) => {
          if (live) {
            show(result);
          }
        });
    const timer = setTimeout(load, filter.search && !paging.current ? 200 : 0);
    return () => {
      clearTimeout(timer);
      live = false;
    };
  }, [filter, trail]);
  function go(next: string[], focus = true) {
    paging.current = focus ? { origin: document.activeElement } : null;
    show(undefined);
    move(next);
  }
  function change(value: Filter) {
    set((current) => ({ ...current, ...value }));
    go(first, false);
  }
  return { filter, change, trail, go, page, results };
}
