'use client';

import type { HandInRow, HandInsQuery } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { readHandIns } from './actions';
import type { HandInsView } from './load';

type Show = HandInsQuery['show'];

interface Listed {
  show: Show;
  rows: readonly HandInRow[];
  next: string | null;
  failed: boolean;
}

const listed = (show: Show, view: HandInsView): Listed => ({
  show,
  rows: view?.items ?? [],
  next: view?.nextCursor ?? null,
  failed: view === null,
});

/** The list as it is on screen: what waits or what was reviewed, read again after each answer. */
export function useHandIns(courseId: string, first: HandInsView) {
  const [list, setList] = useState(() => listed('waiting', first));
  const [busy, setBusy] = useState(false);
  // An answer for a list that was left meanwhile is not shown.
  const asked = useRef(0);

  const read = async (show: Show, cursor?: string): Promise<void> => {
    const turn = ++asked.current;
    setBusy(true);
    const page = await readHandIns(courseId, { show, ...(cursor && { cursor }) }).catch(() => null);
    if (turn !== asked.current) {
      return;
    }
    setBusy(false);
    setList((now) => {
      if (!cursor) {
        return listed(show, page);
      }
      return page
        ? { ...now, rows: [...now.rows, ...page.items], next: page.nextCursor, failed: false }
        : { ...now, failed: true };
    });
  };
  const more = () => (list.next === null ? undefined : read(list.show, list.next));
  return { ...list, busy, choose: (show: Show) => read(show), again: () => read(list.show), more };
}
