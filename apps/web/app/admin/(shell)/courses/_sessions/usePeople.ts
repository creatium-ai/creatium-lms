'use client';

import type { MarkAttendanceBody, SessionDateParams, SessionPerson } from '@open-lms/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { failureText } from '../_copy/reasons';
import { markPeople, readPeople } from './actions';
import { PEOPLE_COPY as P, SESSIONS_COPY as C } from './copy';

interface Listed {
  rows: readonly SessionPerson[];
  next: string | null;
}

/** The people on a date. Undefined while they are read, and null when they could not be. */
function useList({ courseId, dateId }: SessionDateParams) {
  const [list, setList] = useState<Listed | null>();
  // An answer for a dialog that was closed, or for a list read again meanwhile, is not shown.
  const asked = useRef(0);
  const read = useCallback(
    async (cursor?: string): Promise<void> => {
      const turn = ++asked.current;
      const page = await readPeople({ courseId, dateId }, cursor).catch(() => null);
      if (turn !== asked.current) {
        return;
      }
      setList((now) => {
        if (!page) {
          return null;
        }
        const before = cursor && now ? now.rows : [];
        return { rows: [...before, ...page.items], next: page.nextCursor };
      });
    },
    [courseId, dateId],
  );
  useEffect(() => {
    void read();
    return () => {
      asked.current += 1;
    };
  }, [read]);
  return { list, setList, read };
}

/** Who is on a date, and saying who was there. */
export function usePeople(date: SessionDateParams) {
  const { list, setList, read } = useList(date);
  const [marking, setMarking] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const send = async (body: MarkAttendanceBody): Promise<void> => {
    setMarking(body.signUpId ?? 'all');
    setProblem(null);
    const unsure = { kind: 'unreachable' } as const;
    const outcome = await markPeople(date, body).catch(() => unsure);
    if (outcome.kind !== 'saved') {
      setProblem(outcome.kind === 'gone' ? C.gone : failureText(outcome, P.changed));
    }
    if (outcome.kind === 'saved' && body.signUpId !== undefined) {
      const rows = (list?.rows ?? []).map((row) =>
        row.signUpId === body.signUpId ? { ...row, mark: body.mark } : row,
      );
      setList((now) => now && { ...now, rows });
    } else {
      await read();
    }
    setMarking(null);
  };
  const more = () => read(list?.next ?? undefined);
  return { list, marking, problem, send, more, again: () => read() };
}

export type PeopleOnDate = ReturnType<typeof usePeople>;
