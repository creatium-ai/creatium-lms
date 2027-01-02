import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { type PgColumn } from 'drizzle-orm/pg-core';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { ENTRY_FIELDS } from './module-seeds.js';
import { RIGHT_OPTION, SEEDED_QUESTION, WRONG_OPTION } from './question-seeds.js';

/** What the seed writes inside questions and collections has one id in every organisation. */
const IDS_INSIDE = [
  SEEDED_QUESTION,
  RIGHT_OPTION,
  WRONG_OPTION,
  ...Object.values(ENTRY_FIELDS),
] as const;

/**
 * Gives the questions, options and fields of an organisation ids that nobody else has, as it is
 * outside the tests. For a test that looks for the ids of one organisation in the rows of another.
 */
export async function renewIdsInside(db: Database, organisationId: string): Promise<void> {
  const { collectionEntries, courseItems, questions, questionTries } = schema;
  const fresh = IDS_INSIDE.map(() => randomUUID());
  const renewed = (column: PgColumn) =>
    IDS_INSIDE.reduce(
      (text, id, at) => sql`replace(${text}, ${id}, ${fresh[at]})`,
      sql`${column}::text`,
    );
  await db
    .update(questions)
    .set({ options: sql`${renewed(questions.options)}::jsonb` })
    .where(eq(questions.organisationId, organisationId));
  await db
    .update(questionTries)
    .set({
      questions: sql`${renewed(questionTries.questions)}::jsonb`,
      answers: sql`${renewed(questionTries.answers)}::jsonb`,
    })
    .where(eq(questionTries.organisationId, organisationId));
  await db
    .update(courseItems)
    .set({ collection: renewed(courseItems.collection) })
    .where(eq(courseItems.organisationId, organisationId));
  await db
    .update(collectionEntries)
    .set({ answers: sql`${renewed(collectionEntries.answers)}::jsonb` })
    .where(eq(collectionEntries.organisationId, organisationId));
}
