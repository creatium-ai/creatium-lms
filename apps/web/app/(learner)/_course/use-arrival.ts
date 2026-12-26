'use client';

import type { LaunchResponse } from '@open-lms/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { isTransient } from '../_client/learner-api';
import type { LivePlayable } from './use-course';

export interface Arrival<Opened> {
  opened: Opened | null;
  failed: boolean;
  again: () => void;
}

/**
 * Opens a lesson that has nothing to play as soon as it is chosen, so nobody is asked to press once
 * more. `read` takes what the lesson is from the answer, and is the same function at every draw.
 */
export function useArrival<Opened>(
  { launch, took, fail }: LivePlayable,
  read: (answer: LaunchResponse) => Opened | undefined,
): Arrival<Opened> {
  const [opened, setOpened] = useState<Opened | null>(null);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);
  const again = useCallback(async () => {
    if (busy.current) {
      return;
    }
    busy.current = true;
    setFailed(false);
    const result = await launch();
    busy.current = false;
    if (result.ok) {
      const found = read(result.data);
      setOpened(found ?? null);
      setFailed(found === undefined);
      took(result.data.attempt);
    } else if (isTransient(result.failure)) {
      setFailed(true);
    } else {
      fail(result.failure);
    }
  }, [launch, took, fail, read]);
  const asked = useRef(false);
  useEffect(() => {
    // Once: `launch` can become another function while the lesson is read.
    if (!asked.current) {
      asked.current = true;
      void again();
    }
  }, [again]);
  return { opened, failed, again: useCallback(() => void again(), [again]) };
}
