import type { ChangeEnrolmentBody, DueDate, OwnDueDate } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useFreshAfterLeaving } from '../../../../_ui/useFreshAfterLeaving';
import { refreshAfterChange } from '../../../../_update/old-page';
import type { DatesResult } from '../_actions/dates';
import { draftOf } from '../_due/model';
import { datesFailed, datesMoved, type Days } from './dates-copy';
import { endDraftOf, planDates, type Dates, type Opened, type Plan } from './end-model';

export interface DatesAsked {
  /** Left out where the due date is not this person's own. */
  due?: DueDate;
  endsAt: string | null;
  send: (change: ChangeEnrolmentBody) => Promise<DatesResult>;
  onSaved: () => void;
  onClose: () => void;
}

type Wrong = Extract<Plan, { kind: 'wrong' }>;
type Refused = Exclude<DatesResult, { kind: 'done' }>;

/** The fields as they stand over these days: what was typed, else what is stored. */
function formOver({ due, endsAt }: Days, typed: Partial<Dates>): { form: Dates; opened: Opened } {
  const before = { due: draftOf(due), end: endDraftOf(endsAt) };
  const opened = { ...before, dueWas: due as OwnDueDate, endsAt };
  return { form: { ...before, ...typed }, opened };
}

/**
 * Saves over the days that were on screen, and no others. When somebody changed one meanwhile, the
 * page is read again and says what it is now; only a save after that goes over the new one.
 */
function useSeen({ due = { kind: 'none' }, endsAt, send, onSaved }: DatesAsked) {
  const router = useRouter();
  const leaveStale = useFreshAfterLeaving();
  const current: Days = { due, endsAt };
  const [was, setWas] = useState(current);
  const [saving, setSaving] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [refused, setRefused] = useState<Refused | null>(null);
  const seen = refused?.kind === 'moved' ? current : was;

  const save = async (body: ChangeEnrolmentBody): Promise<void> => {
    setSaving(true);
    const result = await send(body).catch(() => ({ kind: 'unreachable' }) as const);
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
  const start = () => {
    setRefused(null);
    setWas(seen);
  };
  const why = (): string | null => {
    if (refused?.kind === 'moved') {
      return refreshing ? null : datesMoved(was, current);
    }
    return refused && datesFailed(refused);
  };
  return { seen, busy: saving || refreshing, problem: why(), start, save };
}

/** The two dates of one person while their dialog is open. */
export function useDates(asked: DatesAsked) {
  const { seen, busy, problem, start, save: send } = useSeen(asked);
  const [typed, setTyped] = useState<Partial<Dates>>({});
  const [wrong, setWrong] = useState<Wrong | null>(null);
  const { form, opened } = formOver(seen, typed);

  const save = async (): Promise<void> => {
    if (busy) {
      return;
    }
    const plan = planDates(form, opened);
    start();
    setWrong(plan.kind === 'wrong' ? plan : null);
    if (plan.kind === 'nothing') {
      asked.onClose();
    } else if (plan.kind === 'send') {
      // A reverted field was left out of this save. Let a conflict refresh supply its latest value.
      setTyped({
        ...(plan.body.due !== undefined && { due: form.due }),
        ...(plan.body.endsAt !== undefined && { end: form.end }),
      });
      await send(plan.body);
    }
  };

  const change = (next: Partial<Dates>) => {
    setWrong(null);
    setTyped({ ...typed, ...next });
  };
  return { form, change, wrong, saving: busy, problem, save };
}
