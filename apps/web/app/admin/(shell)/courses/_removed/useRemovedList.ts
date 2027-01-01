'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import type { Failure } from '../_actions/outcome';
import { olderLessonsAction } from './actions';
import type { RemovedView } from './load';
import { withFirstPage, withOlder, withoutLesson } from './removed-list';

const UNREACHABLE = { kind: 'unreachable' } as const;

const idle = (cursor: string | null) => ({
  cursor,
  loading: false,
  failure: null as Failure | null,
});

/** Only the request for the currently displayed continuation can complete. */
function useOlderPage(
  courseId: string,
  cursor: string | null,
  append: (page: RemovedView) => void,
) {
  const [status, setStatus] = useState(() => idle(cursor));
  const pending = useRef<symbol | null>(null);
  useLayoutEffect(
    () => () => {
      pending.current = null;
    },
    [courseId, cursor],
  );
  if (status.cursor !== cursor) {
    setStatus(idle(cursor));
  }

  const more = async (): Promise<void> => {
    if (pending.current !== null || cursor === null) {
      return;
    }
    const request = Symbol();
    pending.current = request;
    setStatus({ cursor, loading: true, failure: null });
    const answer = await olderLessonsAction(courseId, cursor).catch(() => UNREACHABLE);
    if (pending.current !== request) {
      return;
    }
    pending.current = null;
    setStatus({ cursor, loading: false, failure: answer.kind === 'read' ? null : answer });
    if (answer.kind === 'read') {
      append(answer.page);
    }
  };
  const reset = () => {
    pending.current = null;
    setStatus(idle(cursor));
  };
  return { loading: status.loading, failure: status.failure, more, reset };
}

/** The removed lessons: `first` as the page of the course read them, and older ones on demand. */
export function useRemovedList(courseId: string, first: RemovedView) {
  const [list, setList] = useState(first);
  const [read, setRead] = useState(first);
  const { reset, ...older } = useOlderPage(courseId, list.next, (page) =>
    setList((now) => withOlder(now, page)),
  );
  if (read !== first) {
    setRead(first);
    setList(withFirstPage(list, first));
  }
  /** For a lesson that is not there any more. */
  const drop = (id: string) => setList((now) => withoutLesson(now, id));
  /** Only what is there now: nothing of the list as it was before is left under it. */
  const show = (page: RemovedView) => {
    reset();
    setList(page);
  };
  return { list, ...older, drop, show };
}

export type RemovedList = ReturnType<typeof useRemovedList>;
