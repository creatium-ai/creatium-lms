import { questions, type questionTries } from '../schema.js';
import { type TestDb } from './test-db.js';

type NewQuestion = typeof questions.$inferInsert;

export const RIGHT_OPTION = '5b7a1c52-6a55-4f0e-8c0d-0c5a3f6f1a01';
export const WRONG_OPTION = '5b7a1c52-6a55-4f0e-8c0d-0c5a3f6f1a02';

/** One right answer of two. */
export const QUESTION = {
  kind: 'single',
  text: 'Who do you call first?',
  options: [
    { id: RIGHT_OPTION, text: 'The site lead', right: true },
    { id: WRONG_OPTION, text: 'The press', right: false },
  ],
  accepted: [],
  explanation: 'The site lead knows who is on site.',
  category: 'Safety',
} satisfies Omit<NewQuestion, 'organisationId'>;

/** The question inside `questionTry`. */
export const SEEDED_QUESTION = '7d0c9c43-8f0e-4c5a-9a55-0c5a3f6f1a03';

/** A finished try with that one question, answered right. */
export const questionTry = (organisationId: string, attemptId: string) =>
  ({
    organisationId,
    attemptId,
    number: 1,
    questions: [
      {
        id: SEEDED_QUESTION,
        kind: QUESTION.kind,
        text: QUESTION.text,
        options: QUESTION.options,
        accepted: QUESTION.accepted,
        explanation: QUESTION.explanation,
      },
    ],
    answers: [{ optionIds: [RIGHT_OPTION], words: ['The site lead'], right: true }],
    passPercent: 80,
    score: 100,
    passed: true,
    finishedAt: new Date(),
  }) satisfies typeof questionTries.$inferInsert;

export async function seedQuestion(
  db: TestDb,
  organisationId: string,
  values: Partial<NewQuestion> = {},
): Promise<string> {
  const [row] = await db
    .insert(questions)
    .values({ ...QUESTION, ...values, organisationId })
    .returning({ id: questions.id });
  return row.id;
}
