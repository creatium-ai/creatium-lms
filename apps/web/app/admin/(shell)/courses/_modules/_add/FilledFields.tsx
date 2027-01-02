'use client';

import type { JSX } from 'react';
import { AssignmentFields } from '../../_assignment/AssignmentFields';
import { CollectionFields } from '../../_collection/CollectionFields';
import { QuestionSetFields } from '../../_question-lesson/QuestionSetFields';
import { SessionFields } from '../../_session/SessionFields';
import { PollFields } from '../PollFields';
import type { Filled } from './choices';
import type { FilledLessons } from './useFilled';

interface FilledFieldsProps {
  kind: Filled;
  lessons: FilledLessons;
  into: JSX.Element | null;
}

/** What is asked about a lesson that is filled in here. */
export function FilledFields({ kind, lessons, into }: FilledFieldsProps): JSX.Element {
  switch (kind) {
    case 'session':
      return <SessionFields form={lessons.session} into={into} />;
    case 'questions':
      return <QuestionSetFields form={lessons.questions} into={into} />;
    case 'collection':
      return <CollectionFields form={lessons.collection} into={into} />;
    case 'poll':
      return <PollFields lesson={lessons.poll} into={into} />;
    case 'assignment':
      return <AssignmentFields form={lessons.assignment} into={into} />;
  }
}
