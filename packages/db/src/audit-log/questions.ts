import { and, eq, inArray, sql } from 'drizzle-orm';
import { questions } from '../schema.js';
import { type Lookup } from './lookup.js';

/** A question has no name, so the log shows how it starts. */
export const questionsAsked: Lookup = async (tx, organisationId, ids) => {
  const rows = await tx
    .select({ id: questions.id, name: sql<string>`left(${questions.text}, 200)` })
    .from(questions)
    .where(and(eq(questions.organisationId, organisationId), inArray(questions.id, ids)));
  return rows.map((row) => [row.id, { name: row.name, status: 'active' }]);
};
