'use client';

import type { BulkDueCheck, BulkDueCheckBody, OwnDueDate } from '@open-lms/contracts';
import { useState } from 'react';
import { unlessOld } from '../../../../_update/old-page';
import { applyBulkDueAction, checkBulkDueAction } from '../_actions/bulk-due-actions';
import { dueOf, NO_DUE } from '../_due/model';
import { BULK_COPY, refusedText, savedText } from './bulk-due-copy';

export type BulkWho = BulkDueCheckBody['who'];

export interface BulkDueProps {
  courseId: string;
  who: BulkWho;
  /** Says what was done. The dialog is over then. */
  onSaved: (words: string) => void;
}

/** What the fields hold, looked at by the server. */
interface Checked {
  due: OwnDueDate;
  check: BulkDueCheck;
}

const LOST = { kind: 'unreachable' } as const;

/** One step at a time, with what went wrong in it. */
function useSteps() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const run = async (step: () => Promise<void>): Promise<void> => {
    if (busy) {
      return;
    }
    setBusy(true);
    setProblem(null);
    await step();
    setBusy(false);
  };
  return { busy, problem, setProblem, run };
}

/** Asks the server how many people the date would change, and saves only what was shown. */
function useCounts({ courseId, who, onSaved }: BulkDueProps) {
  const { busy, problem, setProblem, run } = useSteps();
  const [checked, setChecked] = useState<Checked | null>(null);
  const look = async (due: OwnDueDate): Promise<void> => {
    const result = await unlessOld(checkBulkDueAction(courseId, { due, who }), LOST);
    if (result?.kind === 'checked') {
      setChecked({ due, check: result.check });
    } else if (result) {
      setChecked(null);
      setProblem(refusedText(result));
    }
  };
  const save = async ({ due, check }: Checked): Promise<void> => {
    const asked = { due, who, seen: check.seen };
    const result = await unlessOld(applyBulkDueAction(courseId, asked), LOST);
    if (result?.kind === 'done') {
      onSaved(savedText(result.changed, result.keepEarlier, due));
    } else if (result?.kind === 'moved') {
      setProblem(BULK_COPY.moved);
      await look(due);
    } else if (result) {
      setProblem(refusedText(result));
    }
  };
  return {
    ...{ busy, checked, problem },
    look: (due: OwnDueDate) => run(() => look(due)),
    apply: () => (checked ? run(() => save(checked)) : Promise.resolve()),
    back: () => {
      setChecked(null);
      setProblem(null);
    },
  };
}

/** A date first, then how many people it changes, and only then the change. */
export function useBulkDue(props: BulkDueProps) {
  const [draft, change] = useState({ ...NO_DUE, on: true });
  const [wrong, setWrong] = useState(false);
  const { look, ...counts } = useCounts(props);
  const next = async (): Promise<void> => {
    const due = dueOf(draft);
    setWrong(due === null);
    if (due && due.kind !== 'relative') {
      await look(due);
    }
  };
  return { ...counts, draft, change, next, wrong: wrong && dueOf(draft) === null };
}
