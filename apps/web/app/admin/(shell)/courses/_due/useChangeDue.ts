'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useFreshAfterLeaving } from '../../../../_ui/useFreshAfterLeaving';
import { refreshAfterChange } from '../../../../_update/old-page';
import type { DueResult } from '../_actions/due';
import type { ChangeDueProps } from './ChangeDue';
import { dueFailed, dueMoved } from './due-copy';
import { sameDue } from './model';
import { useDue } from './useDue';

type Refused = Exclude<DueResult, { kind: 'done' }>;

/**
 * Saves over the due date that was on screen, and no other. When somebody changed it meanwhile, the
 * page is read again and says what it is now. Only a save after that goes over the new one.
 */
export function useChangeDue({ due: current, send, onSaved }: ChangeDueProps) {
  const router = useRouter();
  const leaveStale = useFreshAfterLeaving();
  const due = useDue(current);
  const [was, setWas] = useState(current);
  const [saving, setSaving] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [refused, setRefused] = useState<Refused | null>(null);
  const seen = refused?.kind === 'moved' ? current : was;
  const busy = saving || refreshing;

  const save = async (): Promise<void> => {
    const next = due.read();
    if (next === null || busy) {
      return;
    }
    setSaving(true);
    setRefused(null);
    setWas(seen);
    const result = await send(next, seen).catch(() => ({ kind: 'unreachable' }) as const);
    setSaving(false);
    if (result.kind === 'done') {
      refreshAfterChange(router);
      onSaved();
      return;
    }
    setRefused(result);
    if (result.kind === 'moved') {
      startRefresh(() => refreshAfterChange(router));
    } else if (result.kind === 'unreachable') {
      leaveStale();
    }
  };

  const why = (): string | null => {
    if (refused?.kind === 'moved') {
      return refreshing ? null : dueMoved(sameDue(current, was) ? null : current);
    }
    return refused && dueFailed(refused);
  };
  return { due, saving: busy, problem: why(), save };
}
