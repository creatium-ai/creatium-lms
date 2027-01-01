'use client';

import type { JSX } from 'react';
import { QuestionSetFields } from '../../_question-lesson/QuestionSetFields';
import { SessionFields } from '../../_session/SessionFields';
import type { Filled } from './choices';
import type { FilledLessons } from './useFilled';

interface FilledFieldsProps {
  kind: Filled;
  lessons: FilledLessons;
  into: JSX.Element | null;
}

/** What is asked about a lesson that is filled in here. */
export function FilledFields({ kind, lessons, into }: FilledFieldsProps): JSX.Element {
  return kind === 'session' ? (
    <SessionFields form={lessons.session} into={into} />
  ) : (
    <QuestionSetFields form={lessons.questions} into={into} />
  );
}
