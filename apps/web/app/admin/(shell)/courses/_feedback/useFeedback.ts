'use client';

import type { CourseSurvey } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { saveFeedbackAction } from './actions';
import {
  bodyOf,
  draftOf,
  edited,
  errorsOf,
  isSame,
  newQuestion,
  switched,
  without,
  type Draft,
  type QuestionEdit,
  type QuestionErrors,
} from './draft';

const NO_ANSWER = 'The LMS could not be reached, so this may not have been saved. Try again.';

export type Saying = { kind: 'saved' } | { kind: 'refused'; reason: string } | null;

export interface Feedback {
  survey: CourseSurvey;
  draft: Draft;
  /** By question, once saving was tried. */
  errors: Readonly<Record<string, QuestionErrors>>;
  saving: boolean;
  isChanged: boolean;
  said: Saying;
  set: (part: Partial<Omit<Draft, 'questions'>>) => void;
  edit: (key: string, part: QuestionEdit) => void;
  add: () => void;
  remove: (key: string) => void;
  /** Resolves to the field to put right first, when there is one. */
  save: () => Promise<string | null>;
}

const wrongIn = ({ enabled, questions }: Draft) =>
  enabled
    ? questions.flatMap((question) => {
        const errors = errorsOf(question);
        return Object.keys(errors).length === 0 ? [] : [[question.key, errors] as const];
      })
    : [];

export const fieldId = (key: string, field: keyof QuestionErrors): string => `${key}-${field}`;

const firstField = ([key, errors]: readonly [string, QuestionErrors]): string =>
  fieldId(key, errors.text ? 'text' : 'options');

/** The ways to change the draft. None of them does anything while it is being saved. */
function useDraft(survey: CourseSurvey, saving: boolean) {
  const [draft, setDraft] = useState(() => draftOf(survey));
  const added = useRef(0);
  const change = (next: (held: Draft) => Draft): void => {
    if (!saving) {
      setDraft(next);
    }
  };
  const edit: Feedback['edit'] = (key, part) =>
    change((held) => ({
      ...held,
      questions: held.questions.map((one) => (one.key === key ? edited(one, part) : one)),
    }));
  const add = (): void => {
    added.current += 1;
    const key = `new-${added.current}`;
    change((held) => ({ ...held, questions: [...held.questions, newQuestion(key)] }));
  };
  const remove = (key: string): void => change((held) => without(held, key));
  const set: Feedback['set'] = ({ enabled, ...part }) =>
    change((held) => ({
      ...(enabled === undefined ? held : switched(held, enabled)),
      ...part,
    }));
  return { draft, setDraft, edit, add, remove, set };
}

/** What a course asks, as it is being changed. All of it is saved at once. */
export function useFeedback(courseId: string, source: CourseSurvey): Feedback {
  const [survey, setSurvey] = useState(source);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const { draft, setDraft, ...changes } = useDraft(source, saving);
  const [said, setSaid] = useState<Saying>(null);
  const wrong = wrongIn(draft);
  const isChanged = !isSame(draft, draftOf(survey));
  const save = async (): Promise<string | null> => {
    setTried(true);
    if (wrong[0] !== undefined) {
      setSaid(null);
      return firstField(wrong[0]);
    }
    setSaving(true);
    setSaid(null);
    const { enabled, withNames, questions } = survey;
    const was = { enabled, withNames, questions };
    const answer = await saveFeedbackAction(courseId, { ...bodyOf(draft), was }).catch(() => null);
    setSaving(false);
    if (answer?.ok) {
      setSurvey(answer.survey);
      setDraft(draftOf(answer.survey));
      setTried(false);
      setSaid({ kind: 'saved' });
    } else {
      setSaid({ kind: 'refused', reason: answer?.reason ?? NO_ANSWER });
    }
    return null;
  };
  const errors = tried ? Object.fromEntries(wrong) : {};
  return { survey, draft, errors, saving, isChanged, said, save, ...changes };
}
