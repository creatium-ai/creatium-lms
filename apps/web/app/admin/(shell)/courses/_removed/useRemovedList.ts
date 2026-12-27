'use client';

import { useRef, useState } from 'react';
import type { Failure } from '../_actions/outcome';
import { olderLessonsAction } from './actions';
import type { RemovedView } from './load';
import { withFirstPage, withOlder, withoutLesson } from './removed-list';

const UNREACHABLE = { kind: 'unreachable' } as const;

/** The removed lessons: `first` as the page of the course read them, and older ones on demand. */
export function useRemovedList(courseId: string, first: RemovedView) {
  const [list, setList] = useState(first);
  const [read, setRead] = useState(first);
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const asking = useRef(false);
  if (read !== first) {
    setRead(first);
    setList(withFirstPage(list, first));
  }

  /** Reads the next page, or the one that failed again. */
  const more = async (): Promise<void> => {
    if (asking.current || list.next === null) {
      return;
    }
    asking.current = true;
    setLoading(true);
    setFailure(null);
    const answer = await olderLessonsAction(courseId, list.next).catch(() => UNREACHABLE);
    asking.current = false;
    setLoading(false);
    if (answer.kind === 'read') {
      setList((now) => withOlder(now, answer.page));
    } else {
      setFailure(answer);
    }
  };
  /** For a lesson that is not there any more. */
  const drop = (id: string) => setList((now) => withoutLesson(now, id));
  /** Only what is there now: nothing of the list as it was before is left under it. */
  const show = (page: RemovedView) => {
    setFailure(null);
    setList(page);
  };
  return { list, loading, failure, more, drop, show };
}

export type RemovedList = ReturnType<typeof useRemovedList>;
