'use client';

import type { AttemptProgress, LaunchResponse } from '@open-lms/contracts';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useHasLeft } from '../../_ui/useHasLeft';
import { isTransient, type ClientResult } from '../_client/learner-api';
import type { LivePlayable } from './use-course';

export interface Arrival<Opened> {
  opened: Opened | null;
  failed: boolean;
  again: () => void;
}

/** A launch can still supply the page or file after the same attempt was finished elsewhere. */
function takeAttempt({ course, took }: LivePlayable, attempt: AttemptProgress): void {
  if (
    course.attempt?.attemptId === attempt.attemptId &&
    course.attempt.completedAt &&
    !attempt.completedAt
  ) {
    return;
  }
  took(attempt);
}

/** A new outline can arrive before the answer. Reopen only if it changed the
 * attempt and the answer doesn't already belong to that new attempt. */
function useCurrentLaunch(
  live: LivePlayable,
  receive: (current: LivePlayable, result: ClientResult<LaunchResponse>) => void,
) {
  const latest = useRef({ live, receive });
  useLayoutEffect(() => {
    latest.current = { live, receive };
  }, [live, receive]);
  const left = useHasLeft();
  const busy = useRef(false);
  return useCallback(async () => {
    if (busy.current) {
      return;
    }
    busy.current = true;
    try {
      do {
        const started = latest.current.live.course.attempt?.attemptId;
        const result = await latest.current.live.launch();
        // A success can still refresh Back. A refusal must not hide the replacement lesson.
        if (left.current && !result.ok) {
          return;
        }
        const current = latest.current.live.course.attempt?.attemptId;
        if (started === current || (result.ok && result.data.attempt.attemptId === current)) {
          latest.current.receive(latest.current.live, result);
          break;
        }
      } while (!left.current);
    } finally {
      busy.current = false;
    }
  }, [left]);
}

/**
 * Opens a lesson that has nothing to play as soon as it is chosen, so nobody is asked to press once
 * more. `read` takes what the lesson is from the answer, and is the same function at every draw.
 */
export function useArrival<Opened>(
  live: LivePlayable,
  read: (answer: LaunchResponse) => Opened | undefined,
): Arrival<Opened> {
  const [opened, setOpened] = useState<Opened | null>(null);
  const [failed, setFailed] = useState(false);
  const launch = useCurrentLaunch(live, (current, result) => {
    if (result.ok) {
      const found = read(result.data);
      setOpened(found ?? null);
      setFailed(found === undefined);
      takeAttempt(current, result.data.attempt);
    } else if (isTransient(result.failure)) {
      setFailed(true);
    } else {
      current.fail(result.failure);
    }
  });
  const again = useCallback(() => {
    setFailed(false);
    void launch();
  }, [launch]);
  const asked = useRef(false);
  useEffect(() => {
    // Once: `launch` can become another function while the lesson is read.
    if (!asked.current) {
      asked.current = true;
      again();
    }
  }, [again]);
  return { opened, failed, again };
}
