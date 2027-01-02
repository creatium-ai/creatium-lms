'use client';

import type { Question } from '@open-lms/contracts';
import { useState, type FormEvent } from 'react';
import { newId } from '../../../../_ui/new-id';
import { unlessOld } from '../../../../_update/old-page';
import { failureText } from '../_copy/reasons';
import { addQuestionAction, saveQuestionAction, type QuestionOutcome } from './actions';
import { CHANGED_ELSEWHERE, GONE, INVALID, SAID } from './copy';
import { bodyOf, draftOf, errorsOf, newDraft, type Draft, type DraftErrors } from './draft';

/** What the form is opened for. A copy starts with the words of a question and is a new one. */
export interface Opened {
  kind: 'new' | 'edit' | 'copy';
  question: Question | null;
}

const LOST = { kind: 'unreachable' } as const;

export function wrongText(outcome: Exclude<QuestionOutcome, { kind: 'done' }>): string {
  if (outcome.kind === 'invalid') {
    return INVALID;
  }
  return outcome.kind === 'gone' ? GONE : failureText(outcome, CHANGED_ELSEWHERE);
}

/** The draft, and sending it once. One key for as long as the form is open: nothing is added twice. */
export function useQuestionForm(opened: Opened, onSaved: (said: string) => void) {
  const { kind, question } = opened;
  const [key] = useState(newId);
  const [draft, setDraft] = useState(() =>
    question ? draftOf(question, kind === 'copy') : newDraft(),
  );
  const [errors, setErrors] = useState<DraftErrors>({});
  const [saving, setSaving] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const isEdit = kind === 'edit' && question !== null;
  const send = () =>
    isEdit
      ? saveQuestionAction(question.id, { ...bodyOf(draft), seenUpdatedAt: question.updatedAt })
      : addQuestionAction({ ...bodyOf(draft), key });
  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    const found = errorsOf(draft);
    setErrors(found);
    if (saving || Object.keys(found).length > 0) {
      return;
    }
    setSaving(true);
    setWrong(null);
    const outcome = await unlessOld<QuestionOutcome>(send(), LOST);
    setSaving(false);
    if (outcome?.kind === 'done') {
      onSaved(isEdit ? SAID.saved : SAID.added);
    } else if (outcome !== null) {
      setWrong(wrongText(outcome));
    }
  };
  const edit = (change: Partial<Draft>): void => setDraft((now) => ({ ...now, ...change }));
  return { draft, edit, setDraft, errors, saving, wrong, submit, isEdit };
}

export type QuestionForm = ReturnType<typeof useQuestionForm>;
