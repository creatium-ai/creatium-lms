'use client';

import type { CourseGroups } from '@open-lms/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { readCourseGroupsAction } from './actions';
import type { Why } from './change';

/** The groups of a course, read anew each time they are opened. */
export function useCourseGroups(courseId: string) {
  const [lists, setLists] = useState<CourseGroups | null>(null);
  const [failed, setFailed] = useState<Why | null>(null);
  const turn = useRef(0);
  const read = useCallback(async () => {
    const mine = (turn.current += 1);
    setFailed(null);
    setLists(null);
    const lost = { kind: 'refused', why: 'unreachable' } as const;
    const answer = await readCourseGroupsAction(courseId).catch(() => lost);
    if (mine !== turn.current) {
      return;
    }
    if (answer.kind === 'ok') {
      setLists(answer.data);
    } else {
      setFailed(answer.why);
    }
  }, [courseId]);
  useEffect(() => {
    void read();
  }, [read]);
  return { lists, failed, read: () => void read() };
}
