import { and, eq, inArray } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { isOffered } from '../../questions/read.js';
import { questions, type QuestionSet } from '../../schema.js';
import { type CourseRow } from '../authoring.js';
import { type HeldItems } from './fill.js';
import { type Ready, type SaveModulesResult } from './save.js';

async function canBeAsked(
  tx: Transaction,
  organisationId: string,
  { questionIds, category }: QuestionSet,
): Promise<boolean> {
  if (category !== null) {
    return (await tx.$count(questions, isOffered(organisationId, category))) > 0;
  }
  const chosen = and(
    eq(questions.organisationId, organisationId),
    inArray(questions.id, questionIds),
  );
  return (await tx.$count(questions, chosen)) === questionIds.length;
}

/**
 * Refuses a lesson with nothing of the company's bank to ask. A category that stays is let be: its
 * questions can be archived later, and its lesson can still be changed.
 */
export async function refusalOfQuestions(
  tx: Transaction,
  { organisationId }: CourseRow,
  { plan: { items } }: Ready,
  held: HeldItems,
): Promise<SaveModulesResult | undefined> {
  for (const { id, questionSet } of [...items.added, ...items.changed]) {
    const was = held.get(id)?.questionSet?.category ?? null;
    const isKept = was !== null && was === questionSet?.category;
    if (questionSet && !isKept && !(await canBeAsked(tx, organisationId, questionSet))) {
      return { status: 'no_such_question' };
    }
  }
  return undefined;
}
