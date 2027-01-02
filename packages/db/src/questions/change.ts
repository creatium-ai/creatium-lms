import { isDeepStrictEqual } from 'node:util';
import { eq, sql } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { holdOpenCompany } from '../company-access.js';
import { idOfTry } from '../made-by-try.js';
import { openScene, stillAllowed } from '../people/change.js';
import { type PeopleActor, type PeoplePolicy } from '../people/types.js';
import { type QuestionOptionJson, questions } from '../schema.js';
import { type Database } from '../sign-in.js';
import { findQuestion, isQuestion } from './read.js';
import { type QuestionResult, type QuestionRow, type QuestionValues } from './types.js';

type Work = (tx: Transaction) => Promise<QuestionResult>;

/** Someone whose role was taken away while this waited changes nothing. */
const asAuthor = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  work: Work,
): Promise<QuestionResult> =>
  db.transaction(async (tx) => {
    const scene = await openScene(tx, actor, policy);
    if (!scene) {
      return { status: 'not_allowed' };
    }
    await holdOpenCompany(tx, actor.organisationId, 'share');
    return (await stillAllowed(scene)) ? work(tx) : { status: 'not_allowed' };
  });

/** The question as it is, held until the transaction ends. */
async function held(tx: Transaction, { organisationId }: PeopleActor, id: string) {
  const [row] = await tx
    .select()
    .from(questions)
    .where(isQuestion(organisationId, id))
    .for('update');
  return row as QuestionRow | undefined;
}

async function answered(tx: Transaction, actor: PeopleActor, id: string): Promise<QuestionResult> {
  const question = await findQuestion(tx, actor.organisationId, id);
  return question ? { status: 'done', question } : { status: 'not_found' };
}

const withIds = (options: QuestionValues['options']): QuestionOptionJson[] =>
  options.map(({ id, text, right }) => ({
    id: id?.toLowerCase() ?? crypto.randomUUID(),
    text,
    right,
  }));

const columnsOf = ({ options, accepted, ...values }: QuestionValues) => ({
  ...values,
  options: withIds(options),
  accepted: [...accepted],
});

/** With a `key`, sending it again adds nothing and answers the question as it is now. */
export const addQuestion = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  { key, ...values }: QuestionValues & { key?: string | undefined },
): Promise<QuestionResult> =>
  asAuthor(db, actor, policy, async (tx) => {
    const id = key === undefined ? crypto.randomUUID() : idOfTry('question', actor, key);
    const added = await tx
      .insert(questions)
      .values({
        ...columnsOf(values),
        id,
        organisationId: actor.organisationId,
        addedBy: actor.id,
      })
      .onConflictDoNothing({ target: questions.id })
      .returning({ id: questions.id });
    if (added.length > 0) {
      await recordAudit(tx, actor, { action: 'question.created', targetId: id, details: {} });
    }
    return answered(tx, actor, id);
  });

/** What an author can see of it. The order and the ids of its options are part of it. */
const contentOf = ({ kind, text, options, accepted, explanation, category }: QuestionRow) => ({
  kind,
  text,
  options: options.map(({ id, text: words, right }) => ({ id, text: words, right })),
  accepted,
  explanation,
  category,
});

/** An option sent without an id is the one in its place when that has the same words. */
const knownIds = (row: QuestionRow, values: QuestionValues): QuestionValues => ({
  ...values,
  options: values.options.map((option, index) => {
    const old = index < row.options.length ? row.options[index] : undefined;
    return old?.text === option.text ? { ...option, id: option.id ?? old.id } : option;
  }),
});

export interface QuestionChange {
  values: QuestionValues;
  /** When it was last changed, as the author saw it. */
  seen: Date;
}

/**
 * The whole question in place of the one there is. Nothing is changed for someone who saw it as it
 * was before another change, unless what they send is already stored: that is a change sent twice.
 */
export const saveQuestion = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  id: string,
  { values, seen }: QuestionChange,
): Promise<QuestionResult> =>
  asAuthor(db, actor, policy, async (tx) => {
    const row = await held(tx, actor, id);
    if (!row) {
      return { status: 'not_found' };
    }
    const next = columnsOf(knownIds(row, values));
    if (!isDeepStrictEqual(contentOf(row), contentOf({ ...row, ...next }))) {
      // To the millisecond, which is all a sender is told.
      if (row.updatedAt.getTime() !== seen.getTime()) {
        return { status: 'changed_elsewhere' };
      }
      await tx
        .update(questions)
        .set({ ...next, updatedAt: sql`now()` })
        .where(eq(questions.id, id));
      await recordAudit(tx, actor, { action: 'question.updated', targetId: id, details: {} });
    }
    return answered(tx, actor, id);
  });

/** Puts a question away, or offers it again. Doing it twice changes nothing the second time. */
export const setQuestionArchived = (
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  id: string,
  archived: boolean,
): Promise<QuestionResult> =>
  asAuthor(db, actor, policy, async (tx) => {
    const row = await held(tx, actor, id);
    if (!row) {
      return { status: 'not_found' };
    }
    if ((row.archivedAt !== null) !== archived) {
      await tx
        .update(questions)
        .set({ archivedAt: archived ? sql`now()` : null, updatedAt: sql`now()` })
        .where(eq(questions.id, id));
      await recordAudit(tx, actor, {
        action: archived ? 'question.archived' : 'question.restored',
        targetId: id,
        details: {},
      });
    }
    return answered(tx, actor, id);
  });
