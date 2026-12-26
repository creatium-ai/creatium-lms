import type { ChangeEnrolmentBody, DueDate } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { DatesResult } from '../_actions/dates';
import { draftOf } from '../_due/model';
import { datesFailed } from './dates-copy';
import { endDraftOf, planDates, type Dates, type Plan } from './end-model';

export interface DatesAsked {
  /** Left out where the due date is not this person's own. */
  due?: DueDate;
  /** Undefined from a server that has no end of access yet. */
  endsAt?: string | null;
  send: (change: ChangeEnrolmentBody) => Promise<DatesResult>;
  onSaved: () => void;
  onClose: () => void;
}

type Wrong = Extract<Plan, { kind: 'wrong' }>;

// The page may get fresh rows while this is open: what was edited goes by what it opened with.
function useDrafts({ due, endsAt = null }: DatesAsked) {
  const [opened] = useState(() => ({
    due: draftOf(due ?? { kind: 'none' }),
    end: endDraftOf(endsAt),
    endsAt,
  }));
  const [form, setForm] = useState<Dates>(opened);
  return { opened, form, setForm };
}

/** The two dates of one person while their dialog is open. */
export function useDates(asked: DatesAsked) {
  const router = useRouter();
  const { opened, form, setForm } = useDrafts(asked);
  const [wrong, setWrong] = useState<Wrong | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const send = async (body: ChangeEnrolmentBody): Promise<void> => {
    setSaving(true);
    const result = await asked.send(body).catch(() => ({ kind: 'unreachable' }) as const);
    setSaving(false);
    if (result.kind === 'done' || result.kind === 'moved') {
      router.refresh();
    }
    if (result.kind === 'done') {
      asked.onSaved();
    } else {
      setProblem(datesFailed(result));
    }
  };

  const save = async (): Promise<void> => {
    if (saving) {
      return;
    }
    const plan = planDates(form, opened);
    setProblem(null);
    setWrong(plan.kind === 'wrong' ? plan : null);
    if (plan.kind === 'nothing') {
      asked.onClose();
    } else if (plan.kind === 'send') {
      await send(plan.body);
    }
  };

  const change = (next: Partial<Dates>) => {
    setWrong(null);
    setForm({ ...form, ...next });
  };
  return { form, change, wrong, saving, problem, save };
}
