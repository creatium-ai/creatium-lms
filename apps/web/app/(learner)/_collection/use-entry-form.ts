'use client';

import {
  checkAnswers,
  shownFields,
  ENTRIES_FULL,
  type CollectionEntry,
  type EntriesSeenBy,
  type EntryAnswers,
  type EntryField,
  type MyLessonGroups,
} from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { newId } from '../../_ui/new-id';
import { addEntry, changeEntry } from '../_client/entries';
import { isTransient, type ClientFailure, type ClientResult } from '../_client/learner-api';
import type { LivePlayable } from '../_course/use-course';
import type { FormTrouble } from './copy';

/** What the form says and keeps what is typed for. Anything else closes the lesson. */
function troubleOf(
  { code, status, paths = [] }: ClientFailure,
  isChange: boolean,
): FormTrouble | undefined {
  if (isTransient({ status })) {
    return 'failed';
  }
  if (code === 'conflict') {
    return paths.includes(ENTRIES_FULL) ? 'full' : 'changed';
  }
  return code === 'not_found' && isChange ? 'gone' : undefined;
}

export interface EntryFormAsked {
  attemptId: string;
  /** The form as it is now: it can change while somebody fills it in. */
  fields: readonly EntryField[];
  /** Who reads what is typed, as the page says. */
  seenBy: EntriesSeenBy;
  /** The groups that fill it, as the page says. */
  groups?: MyLessonGroups;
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

/** The set of groups, where the page says that no other group reads what is added. */
export const ownGroupIn = (groups?: MyLessonGroups): string | null | undefined =>
  groups && (groups.mode === 'apart' || !groups.items.some(({ mine }) => mine))
    ? groups.setId
    : undefined;

interface Press extends Pick<EntryFormAsked, 'attemptId' | 'entry' | 'seenBy'> {
  ownGroupIn: string | null | undefined;
}

/** The same id goes with the same answers, so a press after a lost answer adds nothing. */
function usePress({ attemptId, entry, seenBy, ownGroupIn: setId }: Press) {
  // Said only where it matters: that stays so, also when the lesson just changed.
  const told = {
    ...(seenBy === 'authors' && { seenBy }),
    ...(setId !== undefined && { ownGroupIn: setId }),
  };
  const last = useRef<{ id: string; written: string } | null>(null);
  return (answers: EntryAnswers): Promise<ClientResult<CollectionEntry>> => {
    if (entry) {
      return changeEntry(attemptId, entry.id, { was: entry.changedAt, answers, ...told });
    }
    const written = JSON.stringify(answers);
    if (last.current?.written !== written) {
      last.current = { id: newId(), written };
    }
    return addEntry(attemptId, { id: last.current.id, answers, ...told });
  };
}

/** What came of a press. */
function useOutcome(asked: EntryFormAsked) {
  const { onSaved, onChanged, fail } = asked;
  const [trouble, setTrouble] = useState<FormTrouble | null>(null);
  // Once it is removed meanwhile, what is typed is a new one.
  const [isGone, setGone] = useState(false);
  const settle = (answer: ClientResult<CollectionEntry>): void => {
    if (answer.ok) {
      onSaved();
      return;
    }
    const met = troubleOf(answer.failure, asked.entry !== null && !isGone);
    if (met === undefined) {
      fail({ ...answer.failure, unsaved: true });
      return;
    }
    setTrouble(met);
    setGone((now) => now || met === 'gone');
    if (met === 'changed' || met === 'gone') {
      onChanged();
    }
  };
  return { trouble, setTrouble, isGone, settle };
}

/** One entry as it is typed, checked by the same rule as the API has. */
export function useEntryForm(asked: EntryFormAsked) {
  const { fields } = asked;
  const { trouble, setTrouble, isGone, settle } = useOutcome(asked);
  const [values, setValues] = useState(() => valuesOf(asked.entry));
  const [wrong, setWrong] = useState<readonly string[]>([]);
  const [isSending, setSending] = useState(false);
  // As they were told when they began to type. The form can be another by the time they save.
  const [seenBy] = useState(asked.entry?.onlyAuthors ? 'authors' : asked.seenBy);
  const [setId] = useState(() => ownGroupIn(asked.groups));
  const entry = isGone ? null : asked.entry;
  const press = usePress({ attemptId: asked.attemptId, entry, seenBy, ownGroupIn: setId });
  const change = (id: string, value: string): void => {
    setValues((now) => ({ ...now, [id]: value }));
    setWrong((now) => now.filter((one) => one !== id));
    setTrouble(null);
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
