'use client';

import type { AttemptProgress } from '@open-lms/contracts';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useFreshAfterLeaving } from '../../_ui/useFreshAfterLeaving';
import { isTransient, type ClientResult } from '../_client/learner-api';
import { useCalls } from './calls';
import type { FinishOutcome, FinishStatus } from './FinishNotice';
import { afterLostConfirmation } from './midway';
import type { LivePlayable } from './use-course';

type Finish = { status: FinishStatus; run: () => void };

/** The course has moved on: it is completed, or was begun again for a new certificate. */
const READ_AGAIN: readonly string[] = ['conflict', 'launch_superseded'];

function useSettled({ took, fail, refresh, read }: LivePlayable) {
  const leaveStale = useFreshAfterLeaving();
  return useCallback(
    async (
      result: ClientResult<AttemptProgress>,
      current: () => boolean,
    ): Promise<FinishOutcome> => {
      if (result.ok) {
        took(result.data);
        return 'idle';
      }
      if (READ_AGAIN.includes(result.failure.code)) {
        await refresh();
        return 'idle';
      }
      if (!isTransient(result.failure)) {
        fail(result.failure);
        return 'idle';
      }
      // It may be saved all the same, with only the answer lost.
      const now = await read();
      if (!current()) {
        return 'idle';
      }
      const refused = afterLostConfirmation(now);
      if (refused) {
        fail({ ...refused, refreshOnLeave: true });
        return 'idle';
      }
      const attempt = now.ok ? now.data.attempt : null;
      if (attempt?.completedAt) {
        took(attempt);
        return 'idle';
      }
      leaveStale();
      return now.ok ? 'failed' : 'unknown';
    },
    [took, fail, refresh, read, leaveStale],
  );
}

/** "I have finished": one confirmation at a time; the completion is the server's answer. */
export function useFinish(live: LivePlayable): Finish {
  const attemptId =
    live.course.state === 'in_progress' ? live.course.attempt?.attemptId : undefined;
  const [notice, setNotice] = useState<{ attemptId: string; status: FinishStatus } | null>(null);
  const { confirmFinished } = useCalls();
  const pending = useRef<symbol | null>(null);
  // A fresh attempt can finish while the previous confirmation or its follow-up read is in flight.
  useLayoutEffect(() => {
    pending.current = null;
  }, [attemptId]);
  const settled = useSettled(live);
  const run = useCallback(() => {
    if (pending.current !== null || attemptId === undefined) {
      return;
    }
    const request = Symbol();
    pending.current = request;
    const current = () => pending.current === request;
    setNotice({ attemptId, status: 'pending' });
    void confirmFinished(attemptId).then(async (result) => {
      if (!current()) {
        return;
      }
      const status = await settled(result, current);
      if (current()) {
        pending.current = null;
        setNotice({ attemptId, status });
      }
    });
  }, [confirmFinished, attemptId, settled]);
  return { status: notice && notice.attemptId === attemptId ? notice.status : 'idle', run };
}
