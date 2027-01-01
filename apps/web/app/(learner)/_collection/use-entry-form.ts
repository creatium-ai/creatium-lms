'use client';

import {
  checkAnswers,
  shownFields,
  type CollectionEntry,
  type EntryAnswers,
  type EntryField,
} from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { newId } from '../../_ui/new-id';
import { addEntry, changeEntry } from '../_client/entries';
import { isTransient, type ClientResult } from '../_client/learner-api';
import type { LivePlayable } from '../_course/use-course';
import type { FormTrouble } from './copy';

const CONFLICT = 'conflict';

export interface EntryFormAsked {
  attemptId: string;
  /** The form as it is now: it can change while somebody fills it in. */
  fields: readonly EntryField[];
  /** The entry to change. Null for a new one. */
  entry: CollectionEntry | null;
  onSaved: () => void;
  onChanged: () => void;
  fail: LivePlayable['fail'];
}

const valuesOf = (entry: CollectionEntry | null): EntryAnswers =>
  Object.fromEntries((entry?.answers ?? []).map(({ fieldId, value }) => [fieldId, value]));

/** What is typed in the fields that are still there. */
const fitting = (values: EntryAnswers, fields: readonly EntryField[]): EntryAnswers =>
  Object.fromEntries(shownFields(fields).map(({ id }) => [id, values[id] ?? '']));

/** The same id goes with the same answers, so a press after a lost answer adds nothing. */
function usePress({ attemptId, entry }: EntryFormAsked) {
  const last = useRef<{ id: string; written: string } | null>(null);
  return (answers: EntryAnswers): Promise<ClientResult<CollectionEntry>> => {
    if (entry) {
      return changeEntry(attemptId, entry.id, { was: entry.changedAt, answers });
    }
    const written = JSON.stringify(answers);
    if (last.current?.written !== written) {
      last.current = { id: newId(), written };
    }
    return addEntry(attemptId, { id: last.current.id, answers });
  };
}

/** One entry as it is typed, checked by the same rule as the API has. */
export function useEntryForm(asked: EntryFormAsked) {
  const { fields, entry, onSaved, onChanged, fail } = asked;
  const [values, setValues] = useState(() => valuesOf(entry));
  const [wrong, setWrong] = useState<readonly string[]>([]);
  const [trouble, setTrouble] = useState<FormTrouble | null>(null);
  const [isSending, setSending] = useState(false);
  const press = usePress(asked);
  const change = (id: string, value: string): void => {
    setValues((now) => ({ ...now, [id]: value }));
    setWrong((now) => now.filter((one) => one !== id));
    setTrouble(null);
  };
  const settle = (answer: ClientResult<CollectionEntry>): void => {
    if (answer.ok) {
      onSaved();
    } else if (isTransient(answer.failure)) {
      setTrouble('failed');
    } else if (answer.failure.code === CONFLICT) {
      setTrouble('changed');
      onChanged();
    } else {
      fail({ ...answer.failure, unsaved: true });
    }
  };
  const send = async (): Promise<void> => {
    const answers = fitting(values, fields);
    const checked = checkAnswers(fields, answers);
    setWrong(checked.ok ? [] : checked.wrong);
    if (!checked.ok || isSending) {
      return;
    }
    setSending(true);
    setTrouble(null);
    const answer = await press(answers);
    setSending(false);
    settle(answer);
  };
  return { values, wrong, trouble, isSending, change, send };
}
export type EntryFormState = ReturnType<typeof useEntryForm>;
