'use client';

import type { CourseSurvey } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import {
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

import { useSurveySave, type Saying } from './useSurveySave';

export interface Feedback {
  survey: CourseSurvey;
  review?: CourseSurvey | null;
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
  replace: () => Promise<string | null>;
  readReview: () => Promise<void>;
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
  const {
    survey,
    review,
    saving,
    said,
    save: send,
    readReview: read,
  } = useSurveySave(courseId, source);
  const [tried, setTried] = useState(false);
  const { draft, setDraft, ...changes } = useDraft(source, saving);
  const wrong = wrongIn(draft);
  const accepted = (saved: CourseSurvey | null): void => {
    if (saved) {
      setDraft(draftOf(saved));
      setTried(false);
    }
  };
  const save = async (reviewed?: CourseSurvey): Promise<string | null> => {
    setTried(true);
    if (wrong[0] !== undefined) {
      return firstField(wrong[0]);
    }
    accepted(await send(draft, reviewed));
    return null;
  };
  return {
    survey,
    review,
    draft,
    errors: tried ? Object.fromEntries(wrong) : {},
    saving,
    isChanged: !isSame(draft, draftOf(survey)),
    said,
    save: () => (review === undefined ? save() : Promise.resolve(null)),
    replace: () => (review ? save(review) : Promise.resolve(null)),
    readReview: async () => accepted(await read(draft)),
    ...changes,
  };
}
