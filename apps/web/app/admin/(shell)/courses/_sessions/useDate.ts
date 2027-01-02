'use client';

import type { SessionDate, SessionDateInFile } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { newId } from '../../../../_ui/new-id';
import { ownZone } from '../../../../_ui/session-time';
import { failureText } from '../_copy/reasons';
import { addDate, changeDate, type SessionOutcome } from './actions';
import { SESSIONS_COPY as C } from './copy';
import {
  changedDate,
  checkDate,
  DATE_FIELDS,
  draftOfDate,
  emptyDate,
  type DateDraft,
  type DateErrors,
} from './date-draft';

export const dateField = (name: keyof DateDraft): string => `session-${name}`;

export const whyNot = (outcome: Exclude<SessionOutcome, { kind: 'saved' }>): string =>
  outcome.kind === 'gone' ? C.gone : failureText(outcome, C.conflict);

export interface DateFormProps {
  courseId: string;
  itemId: string;
  /** The date to change, or null for a new one. */
  was: SessionDate | null;
  onSaved: () => void;
}

/** Saves a date, or says why not. */
async function save(
  { courseId, itemId, was }: DateFormProps,
  id: string,
  date: SessionDateInFile,
): Promise<string | null> {
  const sending = was
    ? changeDate({ courseId, dateId: was.id }, { revision: was.revision, ...date })
    : addDate({ courseId, itemId }, { id, ...date });
  const outcome = await sending.catch(() => ({ kind: 'unreachable' }) as const);
  return outcome.kind === 'saved' ? null : whyNot(outcome);
}

/** What is typed about a date, what is wrong with it, and saving it. */
export function useDate(props: DateFormProps) {
  const { was, onSaved } = props;
  const [draft, setDraft] = useState(() => (was ? draftOfDate(was) : emptyDate(ownZone())));
  const [errors, setErrors] = useState<DateErrors>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // The same for every press, so a press after a lost answer adds no second date.
  const [id] = useState(newId);
  const busy = useRef(false);
  const set = (change: Partial<DateDraft>) => {
    setErrors({});
    setDraft((now) => changedDate(now, change));
  };
  const submit = async (): Promise<void> => {
    const checked = checkDate(draft);
    setErrors(checked.ok ? {} : checked.errors);
    if (!checked.ok) {
      const first = DATE_FIELDS.find((name) => checked.errors[name]) ?? 'starts';
      document.getElementById(dateField(first))?.focus();
      return;
    }
    if (busy.current) {
      return;
    }
    busy.current = true;
    setSaving(true);
    setProblem(null);
    const why = await save(props, id, checked.date);
    busy.current = false;
    setSaving(false);
    setProblem(why);
    if (why === null) {
      onSaved();
    }
  };
  return { draft, errors, problem, saving, set, submit };
}

export type DateForm = ReturnType<typeof useDate>;
