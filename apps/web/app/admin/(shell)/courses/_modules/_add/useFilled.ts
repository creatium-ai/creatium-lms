'use client';

import { useAddCollection } from '../../_collection/useCollection';
import { useAddQuestionSet } from '../../_question-lesson/useQuestionSet';
import { useAddSession } from '../../_session/useAddSession';
import type { Draft, DraftItem } from '../draft';
import type { Filled } from './choices';
import type { AddForm } from './useAddForm';

interface FilledProps {
  draft: Draft;
  form: AddForm;
  onSave: (item: DraftItem) => void;
}

/** The fields of each kind of lesson that is filled in here. What is typed stays for a look at another step. */
export function useFilled(props: FilledProps) {
  const session = useAddSession(props);
  const questions = useAddQuestionSet(props);
  const collection = useAddCollection(props);
  return { session, questions, collection } satisfies Record<Filled, unknown>;
}

export type FilledLessons = ReturnType<typeof useFilled>;
