'use client';

import type { DueDate } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { assignCourseAction, countAssignmentAction } from '../_actions/actions';
import type { AssignResult, Audience, CountResult } from '../_actions/assign';
import { useDue } from '../_due/useDue';
import { targetOf } from './model';

const UNREACHABLE = { kind: 'unreachable' } as const;

/** One course for one group or team. One side is where the dialog was opened, one is chosen. */
export interface Choice {
  courseId: string;
  audience: Audience;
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
  return { count, ask };
}

type Refused = Exclude<AssignResult, { kind: 'assigned' }>;

export type OnAssigned = (name: string, created: boolean) => void;

const send = ({ courseId, audience, includeBelow }: Choice, due: DueDate) =>
  assignCourseAction(courseId, targetOf(audience, includeBelow), due).catch(() => UNREACHABLE);

/** Choosing who gets which course: every choice is counted first, and can be saved only then. */
export function useAssign(onAssigned: OnAssigned) {
  const router = useRouter();
  const { count, ask } = useCount();
  const [choice, setChoice] = useState<Choice | null>(null);
  const due = useDue();
  const [failure, setFailure] = useState<Refused | null>(null);
  const [saving, setSaving] = useState(false);
  const sending = useRef(false);
  const unsure = useRef(false);

  const choose = (next: Choice): void => {
    setChoice(next);
    setFailure(null);
    void ask(next);
  };

  const save = async (): Promise<void> => {
    const by = due.read();
    if (sending.current || choice === null || count?.kind !== 'counted' || by === null) {
      return;
    }
    sending.current = true;
    setSaving(true);
    setFailure(null);
    const result = await send(choice, by);
    sending.current = false;
    setSaving(false);
    if (result.kind === 'assigned') {
      router.refresh();
      onAssigned(choice.picked, result.created);
    } else {
      unsure.current ||= result.kind === 'unreachable';
      setFailure(result);
    }
  };

  /**
   * On leaving without a yes. A save that got no answer may be in the list by now. The page is not
   * read again before this: while the LMS is down, that would take the popup and its message away.
   */
  const leave = (): void => {
    if (unsure.current) {
      router.refresh();
    }
  };

  return { choice, count, due, failure, saving, choose, save, leave };
}

export type Assign = ReturnType<typeof useAssign>;
