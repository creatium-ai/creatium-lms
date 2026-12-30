'use client';

import type { DueDate } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { useFreshAfterLeaving } from '../../../../_ui/useFreshAfterLeaving';
import { refreshAfterChange, unlessOld } from '../../../../_update/old-page';
import { assignCourseAction, countAssignmentAction } from '../_actions/actions';
import type { AssignResult, Audience, CountResult, Finishers } from '../_actions/assign';
import { useDue } from '../_due/useDue';
import { targetOf } from './model';

const UNREACHABLE = { kind: 'unreachable' } as const;
const UNCONFIRMED = { kind: 'unconfirmed' } as const;

/**
 * One course for a group, a team or whoever finishes another course. One side is where the dialog
 * was opened, one is chosen.
 */
export interface Choice {
  courseId: string;
  audience: Audience | Finishers;
  includeBelow: boolean;
  /** The name of the side that was chosen, for the dialog and the message. */
  picked: string;
}

/** `count` is null while people are being counted. Only the answer for the latest choice is kept. */
function useCount() {
  const [count, setCount] = useState<CountResult | null>(null);
  const turn = useRef(0);
  const ask = async ({ courseId, audience, includeBelow }: Choice): Promise<void> => {
    turn.current += 1;
    const mine = turn.current;
    setCount(null);
    const target = targetOf(audience, includeBelow);
    const result = await countAssignmentAction(courseId, target).catch(() => UNREACHABLE);
    if (turn.current === mine) {
      setCount(result);
    }
  };
  /** An answer that is still on its way belongs to a choice that is no longer made. */
  const forget = (): void => {
    turn.current += 1;
    setCount(null);
  };
  return { count, ask, forget };
}

/** What is chosen, with its count. `onChange` runs before another choice is counted. */
function useChoice(onChange: () => void) {
  const { count, ask, forget } = useCount();
  const [choice, setChoice] = useState<Choice | null>(null);
  const choose = (next: Choice): void => {
    setChoice(next);
    onChange();
    void ask(next);
  };
  const clear = (): void => {
    setChoice(null);
    onChange();
    forget();
  };
  return { choice, count, choose, clear };
}

type Refused = Exclude<AssignResult, { kind: 'assigned' }>;

export type OnAssigned = (choice: Choice, created: boolean) => void;

async function send({ courseId, audience, includeBelow }: Choice, due: DueDate) {
  const result = await unlessOld(
    assignCourseAction(courseId, targetOf(audience, includeBelow), due),
    UNCONFIRMED,
  );
  return result?.kind === 'unreachable' ? UNCONFIRMED : result;
}

const isUnconfirmed = (result: AssignResult | null): boolean => result?.kind === 'unconfirmed';

/** Choosing who gets which course: every choice is counted first, and can be saved only then. */
export function useAssign(onAssigned: OnAssigned) {
  const router = useRouter();
  const due = useDue();
  const [failure, setFailure] = useState<Refused | null>(null);
  const { choice, count, choose, clear } = useChoice(() => setFailure(null));
  const [saving, setSaving] = useState(false);
  const sending = useRef<'ready' | 'sending' | 'unconfirmed'>('ready');
  const leaveStale = useFreshAfterLeaving();

  const save = async (): Promise<void> => {
    const by = due.read();
    if (
      sending.current !== 'ready' ||
      choice === null ||
      count?.kind !== 'counted' ||
      by === null
    ) {
      return;
    }
    sending.current = 'sending';
    setSaving(true);
    setFailure(null);
    const result = await send(choice, by);
    const unconfirmed = isUnconfirmed(result);
    sending.current = unconfirmed ? 'unconfirmed' : 'ready';
    setSaving(false);
    if (result === null) {
      return;
    }
    if (result.kind === 'assigned') {
      refreshAfterChange(router);
      onAssigned(choice, result.created);
      return;
    }
    if (unconfirmed) {
      leaveStale();
    }
    setFailure(result);
  };

  return { choice, count, due, failure, saving, choose, clear, save };
}

export type Assign = ReturnType<typeof useAssign>;
