'use client';

import type { CompletionMark } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useFreshAfterLeaving } from '../../../../_ui/useFreshAfterLeaving';
import type { MarkResult } from '../_actions/mark';
import { markFailed, markMoved } from './mark-copy';
import { sameMark, seenOf, type Mark } from './model';

export interface SaveMarkProps {
  /** Who is marked. */
  name: string;
  /** How the page says the course is marked, also after it was read again. */
  now: CompletionMark | null;
  /** `was`: the mark that whoever sends it saw. */
  send: (mark: Mark, was: Mark | null) => Promise<MarkResult>;
  onMarked: () => void;
}

type Refused = Exclude<MarkResult, { kind: 'done' }>;

/**
 * Goes over the mark that was on screen, or none, and no other. When somebody changed it meanwhile,
 * the page is read again and says what it is now. Only a save after that goes over the new one.
 */
export function useSaveMark({ name, now, send, onMarked }: SaveMarkProps) {
  const router = useRouter();
  const leaveStale = useFreshAfterLeaving();
  const [was, setWas] = useState(now);
  const [sending, setSending] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [refused, setRefused] = useState<Refused | null>(null);
  const seen = refused?.kind === 'moved' ? now : was;
  const saving = sending || refreshing;

  const save = async (mark: Mark): Promise<void> => {
    setSending(true);
    setRefused(null);
    setWas(seen);
    const unreachable = { kind: 'unreachable' } as const;
    const result = await send(mark, seenOf(seen)).catch(() => unreachable);
    setSending(false);
    if (result.kind === 'done') {
      onMarked();
      return;
    }
    setRefused(result);
    if (result.kind === 'moved') {
      startRefresh(() => router.refresh());
    } else if (result.kind !== 'to_come') {
      // Kept perhaps, or refused for something that the list behind does not show yet.
      leaveStale();
    }
  };

  const why = (): string | null => {
    if (refused?.kind === 'moved') {
      return refreshing ? null : markMoved(name, sameMark(now, was) ? undefined : now);
    }
    return refused && markFailed(refused, name);
  };
  return { saving, problem: why(), save };
}
