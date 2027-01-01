import { and, eq, or, sql } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import {
  attempts,
  collectionEntries,
  courseItems,
  enrolments,
  type EntryAnswer,
} from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { type LearningEvent } from '../events.js';
import { isInGroup } from '../groups/together.js';
import { type AttemptOwner } from '../progress.js';
import {
  type CheckAnswers,
  type CollectionForm,
  type EntriesPage,
  type EntryRow,
  findEntry,
  type FoundEntry,
  listEntries,
} from './rows.js';
import { type EntryGroups, groupsFor, shared } from './seen.js';
import { countedOf, settleAttempt } from './settle.js';
import {
  type CollectionRefusal,
  holdCollection,
  type OpenCollection,
  openCollection,
} from './standing.js';

/** So that one person cannot fill a list that everybody reads. */
export const MAX_ENTRIES_EACH = 100;

export type MyEntriesResult =
  | {
      status: 'found';
      page: Awaited<ReturnType<typeof listEntries>>;
      counted: number;
      groups?: EntryGroups;
    }
  | { status: CollectionRefusal };

/**
 * What the caller may read of a collection: all of their own, and what was let in. Of that, what
 * was written for the authors alone is never for anyone else, and its author can have said that each
 * group sees only its own. `groupId`: what the people of one group added.
 */
export async function listMyEntries(
  db: Database,
  owner: AttemptOwner,
  { groupId, ...page }: EntriesPage & { groupId?: string },
): Promise<MyEntriesResult> {
  const { userId } = owner;
  const open = await openCollection(db, owner);
  if (typeof open === 'string') {
    return { status: open };
  }
  const seen = and(
    eq(enrolments.courseId, open.courseId),
    eq(courseItems.id, open.itemId),
    or(eq(enrolments.id, open.enrolmentId), shared(open, userId)),
    groupId === undefined ? undefined : isInGroup(open, enrolments.userId, groupId),
  );
  return {
    status: 'found',
    page: await listEntries(db, owner.organisationId, seen, page),
    counted: await countedOf(db, owner.attemptId),
    ...(await groupsFor(db, open, userId)),
  };
}

/**
 * `unfit`: the answers do not fit the form, which its author may have changed. `full`: the person
 * has as many as they can. `changed`: the entry, or the round of the course, is another by now.
 */
export type EntryRefusal = CollectionRefusal | 'no_entry' | 'unfit' | 'full' | 'changed';
export type EntryResult =
  { status: 'saved'; entry: FoundEntry; events: LearningEvent[] } | { status: EntryRefusal };

interface Filled extends AttemptOwner {
  check: CheckAnswers;
  /** Who would read it, as the caller was told while writing. The form can say more since. */
  seenBy?: CollectionForm['seenBy'];
}
export interface NewEntry extends Filled {
  id: string;
}
export interface ChangedEntry extends Filled {
  entryId: string;
  /** When it was last changed, as the caller saw it. */
  was: Date;
  /** The fields the caller had before them, also those left empty. */
  asked: readonly string[];
}

/** Written for the authors alone, by the form as it is now or as the writer saw it. */
const isForAuthors = ({ form }: OpenCollection, { seenBy }: Filled): boolean =>
  [form.seenBy, seenBy].includes('authors');

const approvalOf = ({ approval }: CollectionForm) =>
  approval ? null : sql<Date>`coalesce(${collectionEntries.approvedAt}, now())`;

/** The caller's own entry here, in any round. It is held, so an approval waits. */
async function ownEntry(
  tx: Transaction,
  { enrolmentId, itemId }: OpenCollection,
  entryId: string,
): Promise<EntryRow | undefined> {
  const isOwn = sql`exists (select 1 from ${attempts} where ${attempts.id} = ${collectionEntries.attemptId}
    and ${attempts.enrolmentId} = ${enrolmentId}
    and coalesce(${attempts.itemId}, ${attempts.pastItemId}) = ${itemId})`;
  const [entry] = await tx
    .select()
    .from(collectionEntries)
    .where(and(eq(collectionEntries.id, entryId), isOwn))
    .for('update');
  return entry;
}

async function saved(
  tx: Transaction,
  { organisationId, attemptId }: AttemptOwner,
  { form, past }: OpenCollection,
  entryId: string,
): Promise<EntryResult> {
  const attempt = past ? undefined : await settleAttempt(tx, attemptId, form, 'learner');
  const entry = await findEntry(tx, organisationId, entryId, undefined);
  return entry ? { status: 'saved', entry, events: attempt?.events ?? [] } : { status: 'no_entry' };
}

/** What was filled in. The names of the fields can be others since. */
const valuesOf = (answers: readonly EntryAnswer[] | null): string =>
  JSON.stringify(answers?.map(({ fieldId, value }) => [fieldId, value]));

async function add(tx: Transaction, sent: NewEntry, open: OpenCollection): Promise<EntryResult> {
  const { id, organisationId, attemptId, check } = sent;
  const answers = check(open.form.fields);
  const same = await ownEntry(tx, open, id);
  if (same) {
    return valuesOf(same.answers) === valuesOf(answers)
      ? saved(tx, sent, open, id)
      : { status: 'changed' };
  }
  if (open.past) {
    return { status: 'changed' };
  }
  const own = eq(collectionEntries.attemptId, attemptId);
  if ((await tx.$count(collectionEntries, own)) >= MAX_ENTRIES_EACH) {
    return { status: 'full' };
  }
  if (answers === null) {
    return { status: 'unfit' };
  }
  const approvedAt = open.form.approval ? null : sql`now()`;
  const [added] = await tx
    .insert(collectionEntries)
    .values({
      ...{ id, organisationId, attemptId, answers, approvedAt },
      onlyAuthors: isForAuthors(open, sent),
    })
    // The id is in use elsewhere, which is not for this caller to know.
    .onConflictDoNothing()
    .returning({ id: collectionEntries.id });
  return added ? saved(tx, sent, open, id) : { status: 'changed' };
}

/** Adds an entry. Once there are enough that were let in, the lesson is done. */
export const addEntry = (db: Database, sent: NewEntry): Promise<EntryResult> =>
  db.transaction(async (tx) => {
    const open = await holdCollection(tx, sent);
    return typeof open === 'string' ? { status: open } : add(tx, sent, open);
  });

async function change(
  tx: Transaction,
  sent: ChangedEntry,
  open: OpenCollection,
): Promise<EntryResult> {
  const { check, entryId, was, asked } = sent;
  const entry = await ownEntry(tx, open, entryId);
  if (!entry) {
    return { status: 'no_entry' };
  }
  if (entry.updatedAt.getTime() !== was.getTime()) {
    return { status: 'changed' };
  }
  const { fields } = open.form;
  const answers = check(fields);
  if (answers === null) {
    return { status: 'unfit' };
  }
  const shown = new Set(fields.filter(({ hidden }) => !hidden).map(({ id }) => id));
  // What was written in a field that is gone now, or that came back meanwhile, stays as it is.
  const kept = entry.answers.filter(
    ({ fieldId }) => !shown.has(fieldId) || !asked.includes(fieldId),
  );
  await tx
    .update(collectionEntries)
    .set({
      answers: [...answers, ...kept],
      approvedAt: approvalOf(open.form),
      onlyAuthors: entry.onlyAuthors || isForAuthors(open, sent),
      updatedAt: sql`now()`,
    })
    .where(eq(collectionEntries.id, entryId));
  return saved(tx, sent, open, entryId);
}

/** Changes an entry of the caller's own. Where entries are approved, it waits again. */
export const changeEntry = (db: Database, sent: ChangedEntry): Promise<EntryResult> =>
  db.transaction(async (tx) => {
    const open = await holdCollection(tx, sent);
    return typeof open === 'string' ? { status: open } : change(tx, sent, open);
  });

/** Removes an entry of the caller's own. A lesson that was done stays done. */
export const removeMyEntry = (
  db: Database,
  { entryId, ...owner }: AttemptOwner & { entryId: string },
): Promise<{ status: 'removed' | 'no_entry' | CollectionRefusal }> =>
  db.transaction(async (tx) => {
    const open = await holdCollection(tx, owner);
    if (typeof open === 'string') {
      return { status: open };
    }
    const entry = await ownEntry(tx, open, entryId);
    if (!entry) {
      return { status: 'no_entry' };
    }
    await tx.delete(collectionEntries).where(eq(collectionEntries.id, entryId));
    return { status: 'removed' };
  });
