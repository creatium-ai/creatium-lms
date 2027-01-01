'use server';

import { findQuestions, type QuestionsFound } from './find';

// A server action, so Next.js checks that a call comes from this site before it runs. The
// argument is typed for the screen only: it is read again as untrusted input.
export async function findQuestionsAction(asked: {
  search?: string;
  category?: string;
  ids?: string;
}): Promise<QuestionsFound> {
  return findQuestions(asked);
}
