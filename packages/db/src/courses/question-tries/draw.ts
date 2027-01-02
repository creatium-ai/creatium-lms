import { and, eq, inArray, sql } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { isOffered } from '../../questions/read.js';
import { type AskedQuestionJson, questions, type QuestionSet } from '../../schema.js';

const ASKED = {
  id: questions.id,
  kind: questions.kind,
  text: questions.text,
  options: questions.options,
  accepted: questions.accepted,
  explanation: questions.explanation,
};

/** Fewer than the lesson asks for where the category has no more. Empty when it has none left. */
const fromCategory = (
  tx: Transaction,
  organisationId: string,
  category: string,
  count: number,
): Promise<AskedQuestionJson[]> =>
  tx
    .select(ASKED)
    .from(questions)
    .where(isOffered(organisationId, category))
    .orderBy(sql`random()`)
    .limit(count);

async function chosen(
  tx: Transaction,
  organisationId: string,
  ids: string[],
): Promise<AskedQuestionJson[]> {
  const rows = await tx
    .select(ASKED)
    .from(questions)
    .where(and(eq(questions.organisationId, organisationId), inArray(questions.id, ids)));
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

/** The questions of one try, with the words they have now. */
export const draw = (
  tx: Transaction,
  organisationId: string,
  { questionIds, category, count }: QuestionSet,
): Promise<AskedQuestionJson[]> =>
  category === null
    ? chosen(tx, organisationId, questionIds)
    : fromCategory(tx, organisationId, category, count ?? 1);
