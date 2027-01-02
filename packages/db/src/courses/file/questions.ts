import { and, eq, inArray } from 'drizzle-orm';
import { type AuditActor, type Transaction } from '../../audit.js';
import { questions } from '../../schema.js';
import { type CourseItemRow } from '../modules/values.js';

/** A question that goes along in the file of a course. */
export type QuestionInFile = Pick<
  typeof questions.$inferSelect,
  'id' | 'kind' | 'text' | 'options' | 'accepted' | 'explanation' | 'category'
>;

const IN_FILE = {
  id: questions.id,
  kind: questions.kind,
  text: questions.text,
  options: questions.options,
  accepted: questions.accepted,
  explanation: questions.explanation,
  category: questions.category,
};

/** What the lessons have chosen. Those a lesson draws from a category stay in the bank. */
export async function questionsIn(
  tx: Transaction,
  organisationId: string,
  items: readonly CourseItemRow[],
): Promise<QuestionInFile[]> {
  const ids = [...new Set(items.flatMap(({ questionSet }) => questionSet?.questionIds ?? []))];
  return ids.length === 0
    ? []
    : tx
        .select(IN_FILE)
        .from(questions)
        .where(and(eq(questions.organisationId, organisationId), inArray(questions.id, ids)));
}

/** They are offered from now on, as if the person who brings the course had written them. */
export async function addQuestions(
  tx: Transaction,
  { organisationId, ...actor }: AuditActor,
  made: readonly QuestionInFile[],
): Promise<void> {
  const addedBy = actor.type === 'scim_token' ? null : actor.id;
  if (made.length > 0) {
    await tx
      .insert(questions)
      .values(made.map((question) => ({ ...question, organisationId, addedBy })));
  }
}
