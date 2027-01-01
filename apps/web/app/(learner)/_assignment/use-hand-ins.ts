'use client';

import type { HandedInWork, HandInWay, MyHandIns } from '@open-lms/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useHasLeft } from '../../_ui/useHasLeft';
import { readHandIns, sendHandIn } from '../_client/hand-ins';
import { isTransient, type ClientResult } from '../_client/learner-api';
import type { LivePlayable } from '../_course/use-course';
import type { Trouble } from './copy';
import { checkWork, type WorkDraft } from './work-draft';

const CONFLICT = 'conflict';

/** What was handed in so far. Undefined until it is read, and null when it could not be. */
function useMine(attemptId: string, fail: LivePlayable['fail']) {
  const [mine, setMine] = useState<MyHandIns | null>();
  const hasLeft = useHasLeft();
  /** Shows an answer. False for one that may come through on another try. */
  const show = useCallback(
    (answer: ClientResult<MyHandIns>): boolean => {
      if (hasLeft.current) {
        return true;
      }
      if (answer.ok) {
        setMine(answer.data);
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
    setMine((now) => now ?? undefined);
    if (!show(await readHandIns(attemptId))) {
      setMine((now) => now ?? null);
    }
  }, [attemptId, show]);
  useEffect(() => void read(), [read]);
  return { mine, show, read };
}

/**
 * The same id goes with the same work until the server has answered, so a press after a lost
 * answer adds nothing.
 */
function usePressId() {
  const last = useRef<{ id: string; work: string } | null>(null);
  return (work: HandedInWork): string => {
    const written = JSON.stringify(work);
    if (last.current?.work !== written) {
      last.current = { id: crypto.randomUUID(), work: written };
    }
    return last.current.id;
  };
}

interface Task {
  accepts: readonly HandInWay[];
  /** Reads what is asked for again: its author may have changed it. */
  readTask: () => void;
}

/** What is typed, in a way that is still taken. */
const takenAs = (draft: WorkDraft, accepts: readonly HandInWay[]): WorkDraft =>
  accepts.includes(draft.way) ? draft : { ...draft, way: accepts[0] ?? 'text' };

/** The work of a learner for one assignment: what is there, what is typed, and handing it in. */
export function useHandIns(attemptId: string, live: LivePlayable, { accepts, readTask }: Task) {
  const { mine, show, read } = useMine(attemptId, live.fail);
  const [typed, setDraft] = useState<WorkDraft>({ way: 'text', text: '', link: '' });
  const draft = takenAs(typed, accepts);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [isSending, setSending] = useState(false);
  const busy = useRef(false);
  const idOf = usePressId();
  const change = (next: Partial<WorkDraft>) => {
    setTrouble(null);
    setDraft((now) => ({ ...now, ...next }));
  };
  const settle = async (answer: ClientResult<MyHandIns>): Promise<void> => {
    if (answer.ok) {
      show(answer);
      setDraft((now) => ({ ...now, text: '', link: '' }));
      await live.refresh();
    } else if (answer.failure.code === CONFLICT) {
      setTrouble('changed');
      readTask();
      await read();
    } else if (!show(answer)) {
      setTrouble('failed');
    }
  };
  const send = async (): Promise<void> => {
    const checked = checkWork(draft);
    setTrouble(checked.ok ? null : checked.trouble);
    if (!checked.ok || busy.current) {
      return;
    }
    busy.current = true;
    setSending(true);
    const { work } = checked;
    await settle(await sendHandIn(attemptId, { id: idOf(work), work }));
    busy.current = false;
    setSending(false);
  };
  return { mine, read, show, draft, change, trouble, isSending, send };
}

export type HandIns = ReturnType<typeof useHandIns>;
