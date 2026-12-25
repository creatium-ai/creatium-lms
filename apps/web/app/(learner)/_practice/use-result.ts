'use client';

import type { ContextLaunchResponse, LaunchResultBody } from '@open-lms/contracts';
import { useCallback, useRef, useState } from 'react';
import type { LivePlayable } from '../_course/use-course';
import { isTransient, sendLaunchResult, type ClientFailure } from '../_client/learner-api';

export type Saving = 'none' | 'saving' | 'saved' | 'failed' | 'elsewhere';

export interface PracticeResult {
  saving: Saving;
  /** From 0 to 1, as the server stored it. */
  score: number | null;
  /** The session is over; its score and skills may be given now or later. */
  finish(report: LaunchResultBody): void;
  /** Sends again what did not save. */
  retry(): void;
}

// Launched again in another tab or on another device: the server takes only the latest launch.
const isElsewhere = ({ code }: ClientFailure): boolean => code === 'not_found';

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

/** How much a report says. The same news often comes twice, under two names. */
function worthOf({ score, skills }: LaunchResultBody): number {
  const says = [true, score !== undefined, skills, skills?.some(({ improve }) => improve)];
  return says.findLastIndex(Boolean);
}

/** Saves what one launch reports. Safe to repeat: the server keeps the first score it gets. */
export function useResult({ launchId }: ContextLaunchResponse, live: LivePlayable): PracticeResult {
  const [saving, setSaving] = useState<Saving>('none');
  const [score, setScore] = useState<number | null>(null);
  const known = useRef<LaunchResultBody>({});
  const sent = useRef(-1);
  const { took, fail } = live;
  const save = useCallback(async () => {
    setSaving('saving');
    const result = await sendLaunchResult(launchId, known.current);
    if (result.ok) {
      took(result.data.attempt);
      setScore((now) => result.data.score ?? now);
      setSaving('saved');
      return;
    }
    const { failure } = result;
    if (isElsewhere(failure) || isTransient(failure)) {
      setSaving(isElsewhere(failure) ? 'elsewhere' : 'failed');
    } else {
      fail(failure);
    }
  }, [launchId, took, fail]);
  const send = useOneAtATime(save);
  const finish = useCallback(
    (report: LaunchResultBody) => {
      const { score: first } = known.current;
      const skills = report.skills ?? known.current.skills;
      const now = { score: first ?? report.score, skills };
      if (worthOf(now) <= sent.current) {
        return;
      }
      known.current = now;
      sent.current = worthOf(now);
      void send();
    },
    [send],
  );
  return { saving, score, finish, retry: () => void send() };
}
