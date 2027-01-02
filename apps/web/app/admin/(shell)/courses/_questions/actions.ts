'use server';

import { AddQuestionBody, QuestionParams, SaveQuestionBody } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { addQuestion, saveQuestion, setQuestionArchived } from '../../../../_api/questions';
import { failureOf, type Failure } from '../_actions/outcome';
import { QUESTIONS_PATH } from './question-state';

export type QuestionOutcome = { kind: 'done' } | { kind: 'invalid' } | Failure;

const INVALID = { kind: 'invalid' } as const;
type Answer = Awaited<ReturnType<typeof addQuestion>>;

function outcomeOf(answer: Answer): QuestionOutcome {
  if (answer.ok) {
    revalidatePath(QUESTIONS_PATH);
    return { kind: 'done' };
  }
  if (answer.kind === 'conflict') {
    // The list behind the window then has the question as it is now.
    revalidatePath(QUESTIONS_PATH);
  }
  return answer.kind === 'invalid' ? INVALID : failureOf(answer);
}

// Server actions can be called with anything, so what arrives is read like any other input.
export async function addQuestionAction(input: unknown): Promise<QuestionOutcome> {
  const body = AddQuestionBody.safeParse(input);
  return body.success ? outcomeOf(await addQuestion(body.data)) : INVALID;
}

export async function saveQuestionAction(id: string, input: unknown): Promise<QuestionOutcome> {
  const params = QuestionParams.safeParse({ questionId: id });
  const body = SaveQuestionBody.safeParse(input);
  return params.success && body.success
    ? outcomeOf(await saveQuestion(params.data.questionId, body.data))
    : INVALID;
}

export async function archiveQuestionAction(
  id: string,
  archived: boolean,
): Promise<QuestionOutcome> {
  const params = QuestionParams.safeParse({ questionId: id });
  return params.success && typeof archived === 'boolean'
    ? outcomeOf(await setQuestionArchived(params.data.questionId, archived))
    : INVALID;
}
