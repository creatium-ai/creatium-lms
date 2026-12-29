'use client';

import type { ContextLaunchResponse } from '@open-lms/contracts';
import { useCallback, useRef, useState } from 'react';
import { useFreshAfterLeaving } from '../../_ui/useFreshAfterLeaving';
import { useCalls } from '../_course/calls';
import type { LivePlayable } from '../_course/use-course';
import { useRefusal, type Saving } from './refused-result';

export interface PracticeResult {
  saving: Saving;
  /** From 0 to 1, as the server stored it. */
  score: number | null;
  /** The session is over; its score may be given now or later. */
  finish(score?: number): void;
  /** Sends again what did not save. */
  retry(): void;
}

/**
 * Runs `save` one at a time, and once more for news that came meanwhile. So the last answer is
 * about the latest news: an end that saves late must not hide a score that did not.
 */
function useOneAtATime(save: () => Promise<void>): () => Promise<void> {
  const busy = useRef(false);
  const waiting = useRef(false);
  return useCallback(async () => {
    waiting.current = true;
    if (busy.current) {
      return;
    }
    busy.current = true;
    while (waiting.current) {
      waiting.current = false;
      await save();
    }
    busy.current = false;
  }, [save]);
}

/** Tells the server that this launch is over, with its score where there is one. */
function useReport({ launchId }: ContextLaunchResponse) {
  const { sendLaunchResult } = useCalls();
  return useCallback(
    (score?: number) => sendLaunchResult(launchId, score === undefined ? {} : { score }),
    [sendLaunchResult, launchId],
  );
}

/** Saves what one launch reports. Safe to repeat: the server keeps the first score it gets. */
export function useResult(launch: ContextLaunchResponse, live: LivePlayable): PracticeResult {
  const [saving, setSaving] = useState<Saving>('none');
  const [score, setScore] = useState<number | null>(null);
  const known = useRef<number | undefined>(undefined);
  const sent = useRef<Set<string>>(new Set());
  const savingAfter = useRefusal();
  const { took, fail } = live;
  const leaveStale = useFreshAfterLeaving();
  const report = useReport(launch);
  const save = useCallback(async () => {
    setSaving('saving');
    const result = await report(known.current);
    if (result.ok) {
      took(result.data.attempt);
      setScore((now) => result.data.score ?? now);
      setSaving('saved');
      return;
    }
    leaveStale();
    const after = savingAfter(result.failure);
    if (after === null) {
      return fail(result.failure);
    }
    setSaving(after);
  }, [report, took, fail, leaveStale, savingAfter]);
  const send = useOneAtATime(save);
  const finish = useCallback(
    (given?: number) => {
      known.current ??= given;
      // The same news often comes twice, under two names.
      const news = known.current === undefined ? 'over' : 'scored';
      if (sent.current.has(news) || sent.current.has('scored')) {
        return;
      }
      sent.current.add(news);
      void send();
    },
    [send],
  );
  return { saving, score, finish, retry: () => void send() };
}
