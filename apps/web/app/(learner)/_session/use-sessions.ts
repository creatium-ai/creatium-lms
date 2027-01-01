'use client';

import type { MySessions } from '@open-lms/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useHasLeft } from '../../_ui/useHasLeft';
import { isTransient, type ClientResult } from '../_client/learner-api';
import { chooseSession, readSessions, type SessionChoice } from '../_client/sessions';
import type { LivePlayable } from '../_course/use-course';
import type { Trouble } from './copy';

const CONFLICT = 'conflict';

/** The dates. Undefined until they are read, and null when they could not be. */
function useDates(attemptId: string, fail: LivePlayable['fail']) {
  const [now, setNow] = useState<MySessions | null>();
  const hasLeft = useHasLeft();
  /** Shows an answer. False for one that may come through on another try. */
  const show = useCallback(
    (answer: ClientResult<MySessions>): boolean => {
      if (hasLeft.current) {
        return true;
      }
      if (answer.ok) {
        setNow(answer.data);
        return true;
      }
      if (isTransient(answer.failure) || answer.failure.code === CONFLICT) {
        return false;
      }
      fail(answer.failure);
      return true;
    },
    [fail, hasLeft],
  );
  const read = useCallback(async () => {
    setNow((before) => before ?? undefined);
    if (!show(await readSessions(attemptId))) {
      setNow((before) => before ?? null);
    }
  }, [attemptId, show]);
  useEffect(() => void read(), [read]);
  return { now, show, read };
}

/** The dates of a classroom session, and the learner's place on one of them. */
export function useSessions(attemptId: string, { fail }: Pick<LivePlayable, 'fail'>) {
  const { now, show, read } = useDates(attemptId, fail);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [saving, setSaving] = useState<SessionChoice | null>(null);
  const busy = useRef(false);
  const choose = async (choice: SessionChoice): Promise<void> => {
    if (busy.current) {
      return;
    }
    busy.current = true;
    setTrouble(null);
    setSaving(choice);
    const answer = await chooseSession(attemptId, choice);
    if (!show(answer)) {
      const isOld = !answer.ok && answer.failure.code === CONFLICT;
      setTrouble(isOld ? 'changed' : 'failed');
      if (isOld) {
        await read();
      }
    }
    busy.current = false;
    setSaving(null);
  };
  return { attemptId, now, read, trouble, saving, choose };
}

export type Sessions = ReturnType<typeof useSessions>;
