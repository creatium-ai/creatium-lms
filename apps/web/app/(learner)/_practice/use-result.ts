'use client';

import type { ContextLaunchResponse, LaunchResultBody } from '@open-lms/contracts';
import { useCallback, useRef, useState } from 'react';
import { useFreshAfterLeaving } from '../../_ui/useFreshAfterLeaving';
import { useCalls } from '../_course/calls';
import type { LivePlayable } from '../_course/use-course';
import { useRefusal, type Saving } from './refused-result';

export interface PracticeResult {
  saving: Saving;
  /** From 0 to 1, as the server stored it. */
  score: number | null;
  /** The session is over; its score and skills may be given now or later. */
  finish(report: LaunchResultBody): void;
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

// The end, score, and skill feedback can arrive separately.
function mergeReport(previous: LaunchResultBody, report: LaunchResultBody): LaunchResultBody {
  const hasFeedback = (body: LaunchResultBody) => body.skills?.some((skill) => skill.improve);
  const more = !hasFeedback(previous) && hasFeedback(report);
  const skills = more ? report.skills : (previous.skills ?? report.skills);
  return { score: previous.score ?? report.score, skills };
}

const isSame = (one: LaunchResultBody, other: LaunchResultBody): boolean =>
  one.score === other.score && one.skills === other.skills;

/** Skills that come after a saved result are extra: losing them loses no completion or score. */
function useReport({ launchId }: ContextLaunchResponse) {
  const { sendLaunchResult } = useCalls();
  const kept = useRef<LaunchResultBody | null>(null);
  return useCallback(
    async (body: LaunchResultBody) => {
      const result = await sendLaunchResult(launchId, body);
      if (result.ok) {
        kept.current = body;
      }
      const isKept = kept.current !== null && kept.current.score === body.score;
      return { result, isKept };
    },
    [sendLaunchResult, launchId],
  );
}

/** Saves what one launch reports. Safe to repeat: the server keeps the first score it gets. */
export function useResult(launch: ContextLaunchResponse, live: LivePlayable): PracticeResult {
  const [saving, setSaving] = useState<Saving>('none');
  const [score, setScore] = useState<number | null>(null);
  const known = useRef<LaunchResultBody>({});
  const sent = useRef(false);
  const savingAfter = useRefusal();
  const { took, fail } = live;
  const leaveStale = useFreshAfterLeaving();
  const report = useReport(launch);
  const save = useCallback(async () => {
    setSaving('saving');
    const { result, isKept } = await report(known.current);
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
    setSaving(isKept ? 'saved' : after);
  }, [report, took, fail, leaveStale, savingAfter]);
  const send = useOneAtATime(save);
  const finish = useCallback(
    (told: LaunchResultBody) => {
      const now = mergeReport(known.current, told);
      if (sent.current && isSame(now, known.current)) {
        return;
      }
      known.current = now;
      sent.current = true;
      void send();
    },
    [send],
  );
  return { saving, score, finish, retry: () => void send() };
}
