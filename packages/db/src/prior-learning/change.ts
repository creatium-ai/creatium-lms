import { and, eq, ne, sql } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../audit.js';
import { holdCompanyStorage } from '../company-storage.js';
import { priorLearning as prior, priorLearningFiles as files, users } from '../schema.js';
import { type Database } from '../sign-in.js';
import { ofPerson, type PriorLearningFile, type PriorLearningKey, thisOne } from './read.js';

export type NewPriorLearningRow = Pick<
  typeof prior.$inferSelect,
  'title' | 'issuer' | 'issuedOn' | 'expiresOn' | 'link'
>;

export interface PriorLearningFileInput extends PriorLearningFile {
  /** The most bytes one person can have in all of their files. */
  most: number;
}

/** `reviewed`: it was decided on, so it stays as the reviewer saw it. */
export type PriorLearningResult = 'saved' | 'not_found' | 'reviewed' | 'full';

/** The person themselves: nobody else adds, changes or removes one. */
type Learner = AuditActor & { id: string };

const ownerOf = ({ organisationId, id: userId }: Learner) => ({ organisationId, userId });

/** One change at a time for a person, so that two of them cannot pass a limit together. */
const holdPerson = (tx: Transaction, actor: Learner) =>
  tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, actor.id), eq(users.organisationId, actor.organisationId)))
    .for('no key update');

/** The id of the new one, or undefined once the person has as many as they can. */
export async function addPriorLearning(
  db: Database,
  actor: Learner,
  input: NewPriorLearningRow,
  most: number,
): Promise<string | undefined> {
  const owner = ownerOf(actor);
  return db.transaction(async (tx) => {
    await holdPerson(tx, actor);
    if ((await tx.$count(prior, ofPerson(owner))) >= most) {
      return undefined;
    }
    const [added] = await tx
      .insert(prior)
      .values({ ...input, ...owner })
      .returning({ id: prior.id });
    await recordAudit(tx, actor, {
      action: 'person.prior_learning_added',
      targetId: actor.id,
      details: { priorLearningId: added.id },
    });
    return added.id;
  });
}

/** What the other files of the person take. */
async function bytesOf(tx: Transaction, actor: Learner, exceptId: string): Promise<number> {
  const [row] = await tx
    .select({ bytes: sql<number>`coalesce(sum(octet_length(${files.bytes})), 0)`.mapWith(Number) })
    .from(files)
    .where(
      and(
        eq(files.userId, actor.id),
        eq(files.organisationId, actor.organisationId),
        ne(files.priorLearningId, exceptId),
      ),
    );
  return row.bytes;
}

/** Why it cannot have this file, or the revision it has now. */
async function holdForFile(
  tx: Transaction,
  actor: Learner,
  key: PriorLearningKey,
  { bytes, most }: PriorLearningFileInput,
): Promise<number | Exclude<PriorLearningResult, 'saved'>> {
  await holdPerson(tx, actor);
  const [found] = await tx
    .select({ state: prior.state, revision: prior.revision })
    .from(prior)
    .where(thisOne(key))
    .for('update');
  if (!found) {
    return 'not_found';
  }
  if (found.state !== 'waiting') {
    return 'reviewed';
  }
  return (await bytesOf(tx, actor, key.id)) + bytes.length > most ? 'full' : found.revision;
}

/** Keeps the file of one that waits for its review, in place of the one it had. */
export async function keepPriorLearningFile(
  db: Database,
  actor: Learner,
  id: string,
  input: PriorLearningFileInput,
): Promise<PriorLearningResult> {
  const owner = ownerOf(actor);
  const key = { ...owner, id };
  const { contentType, bytes } = input;
  return db.transaction(async (tx) => {
    const held = await holdForFile(tx, actor, key, input);
    if (typeof held === 'string') {
      return held;
    }
    // The old one goes first, so that its room counts as free.
    await tx.delete(files).where(eq(files.priorLearningId, id));
    await holdCompanyStorage(tx, actor.organisationId, bytes.length);
    await tx.insert(files).values({ ...owner, priorLearningId: id, contentType, bytes });
    await tx
      .update(prior)
      .set({ revision: held + 1 })
      .where(thisOne(key));
    await recordAudit(tx, actor, {
      action: 'person.prior_learning_file_added',
      targetId: actor.id,
      details: { priorLearningId: id },
    });
    return 'saved';
  });
}

/** Takes one away with its file. An accepted one stays, as somebody relied on it. */
export async function removePriorLearning(
  db: Database,
  actor: Learner,
  id: string,
): Promise<Exclude<PriorLearningResult, 'full'>> {
  const key = { ...ownerOf(actor), id };
  return db.transaction(async (tx) => {
    const [removed] = await tx
      .delete(prior)
      .where(and(thisOne(key), ne(prior.state, 'accepted')))
      .returning({ id: prior.id });
    if (!removed) {
      return (await tx.$count(prior, thisOne(key))) > 0 ? 'reviewed' : 'not_found';
    }
    await recordAudit(tx, actor, {
      action: 'person.prior_learning_removed',
      targetId: actor.id,
      details: { priorLearningId: id },
    });
    return 'saved';
  });
}
