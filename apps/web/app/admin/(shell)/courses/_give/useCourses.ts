import { useCallback, useEffect, useRef, useState } from 'react';
import { notYetIn } from '../../../../_ui/not-yet-in';
import type { CoursePick } from '../_actions/find-courses';
import { findPublishedAction } from './actions';

interface Pages {
  courses: CoursePick[];
  next: string | null;
}
const EMPTY: Pages = { courses: [], next: null };
const idOf = ({ id }: CoursePick): string => id;

/** The published courses found, a page at a time. Only the answer to the latest search is shown. */
export function useCourses() {
  const [pages, setPages] = useState(EMPTY);
  const [state, setState] = useState<'loading' | 'failed' | 'ready'>('loading');
  const asked = useRef({ turn: 0, text: '' });

  const ask = useCallback(async (text: string, after: string | null) => {
    const turn = asked.current.turn + 1;
    asked.current = { turn, text };
    setState('loading');
    const found = await findPublishedAction(text, after).catch(() => null);
    if (asked.current.turn !== turn) {
      return;
    }
    if (found?.kind !== 'found') {
      setState('failed');
      return;
    }
    setState('ready');
    setPages(({ courses }) => {
      const before = after === null ? [] : courses;
      return { courses: [...before, ...notYetIn(before, found.items, idOf)], next: found.next };
    });
  }, []);

  useEffect(() => {
    void ask('', null);
  }, [ask]);

  return {
    ...pages,
    state,
    search: (text: string) => {
      setPages(EMPTY);
      void ask(text.trim(), null);
    },
    /** The next page, or the one that failed. */
    load: () => void ask(asked.current.text, pages.next),
  };
}
