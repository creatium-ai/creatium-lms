'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { notYetIn } from '../../../../_ui/not-yet-in';
import { findCoursePeopleAction } from './actions';
import type { Member, PeoplePage, Why } from './change';

const NOBODY: PeoplePage = { people: [], next: null };
const LOST = { kind: 'refused', why: 'unreachable' } as const;

interface Asked {
  q: string;
  cursor: string | null;
}

const questionOf = ({ q, cursor }: Asked, groupId: string | null) => ({
  ...(q ? { q } : {}),
  ...(groupId ? { groupId } : {}),
  ...(cursor ? { cursor } : {}),
});

const withPage = (shown: Member[], { people, next }: PeoplePage): PeoplePage => ({
  people: [...shown, ...notYetIn(shown, people, ({ id }: Member) => id)],
  next,
});

/** The people of a course by name, a page at a time. Only the answer to the latest question counts. */
export function useCoursePeople(courseId: string, groupId: string | null) {
  const [found, setFound] = useState(NOBODY);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState<Why | null>(null);
  const latest = useRef<Asked>({ q: '', cursor: null });

  const ask = useCallback(
    async (asked: Asked) => {
      latest.current = asked;
      setLoading(true);
      setFailed(null);
      const question = questionOf(asked, groupId);
      const answer = await findCoursePeopleAction(courseId, question).catch(() => LOST);
      if (latest.current !== asked) {
        return;
      }
      setLoading(false);
      if (answer.kind !== 'ok') {
        setFailed(answer.why);
        return;
      }
      const { data } = answer;
      setFound((before) => withPage(asked.cursor ? before.people : [], data));
    },
    [courseId, groupId],
  );

  useEffect(() => {
    void ask({ q: '', cursor: null });
  }, [ask]);

  return {
    ...found,
    loading,
    failed,
    search: (q: string) => void ask({ q: q.trim(), cursor: null }),
    more: () => void ask({ q: latest.current.q, cursor: found.next }),
    again: () => void ask({ ...latest.current }),
  };
}
