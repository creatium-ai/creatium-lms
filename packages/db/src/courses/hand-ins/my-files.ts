import { and, eq, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { type Transaction } from '../../audit.js';
import { holdCompanyStorage } from '../../company-storage.js';
import { attempts, enrolments, handInFiles, users } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { type AttemptOwner } from '../progress.js';
import { waitingAt } from './draft-files.js';
import { fileSize, type HandInFileBytes } from './file-list.js';
import { type Mine, mineOf } from './mine.js';
import { canHandIn, ofSameLesson, versionsOf } from './rows.js';
import {
  refusalOf,
  type Standing,
  standingOf,
  type StandingRefusal,
  takes,
  whileHeld,
} from './standing.js';

export interface NewHandInFile extends AttemptOwner, HandInFileBytes {
  id: string;
  limits: {
    /** The most files of one version. */
    files: number;
    /** The most bytes one person can have in the files of all their assignments. */
    allFileBytes: number;
  };
}

/** `closed`: nothing can be handed in now, or no files. `full`: the person has no room left. */
type FileRefusal = StandingRefusal | 'closed' | 'too_many' | 'full';
export type HandInFileResult = ({ status: 'saved' } & Mine) | { status: FileRefusal };

/** One upload at a time for a person, so that two of them cannot pass a limit together. */
const holdPerson = (tx: Transaction, { userId, organisationId }: AttemptOwner) =>
  tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, userId), eq(users.organisationId, organisationId)))
    .for('no key update');

async function bytesOf(tx: Transaction, { userId, organisationId }: AttemptOwner): Promise<number> {
  const [row] = await tx
    .select({ bytes: sql<number>`coalesce(sum(${fileSize}), 0)`.mapWith(Number) })
    .from(handInFiles)
    .innerJoin(attempts, eq(attempts.id, handInFiles.attemptId))
    .innerJoin(enrolments, eq(enrolments.id, attempts.enrolmentId))
    .where(and(eq(enrolments.userId, userId), eq(handInFiles.organisationId, organisationId)));
  return row.bytes;
}

async function add(
  tx: Transaction,
  { limits, userId, ...file }: NewHandInFile,
  standing: Standing,
): Promise<HandInFileResult> {
  const owner = { ...file, userId };
  const saved = async () => ({ status: 'saved' as const, ...(await mineOf(tx, owner, standing)) });
  const [newest] = await versionsOf(tx, owner);
  if (standing.past || !takes(standing, 'file') || !canHandIn(newest)) {
    return { status: 'closed' };
  }
  if ((await tx.$count(handInFiles, and(waitingAt(owner), eq(handInFiles.id, file.id)))) > 0) {
    return saved();
  }
  if ((await tx.$count(handInFiles, waitingAt(owner))) >= limits.files) {
    return { status: 'too_many' };
  }
  if ((await bytesOf(tx, owner)) + file.bytes.length > limits.allFileBytes) {
    return { status: 'full' };
  }
  await holdCompanyStorage(tx, file.organisationId, file.bytes.length);
  const added = await tx.insert(handInFiles).values(file).onConflictDoNothing().returning({
    id: handInFiles.id,
  });
  // The id is in use somewhere else, which is not for this caller to know.
  return added.length === 0 ? { status: 'closed' } : saved();
}

/** Keeps a file for the version that its learner hands in next. */
export const keepHandInFile = (db: Database, file: NewHandInFile): Promise<HandInFileResult> =>
  db.transaction(async (tx) => {
    await holdPerson(tx, file);
    return whileHeld(tx, file, (standing) => add(tx, file, standing));
  });

/** Takes away a file that was not handed in. One that was stays with its version. */
export const removeHandInFile = (
  db: Database,
  { id, ...owner }: AttemptOwner & { id: string },
): Promise<({ status: 'saved' } & Mine) | { status: StandingRefusal }> =>
  db.transaction((tx) =>
    whileHeld(tx, owner, async (standing) => {
      await tx.delete(handInFiles).where(and(waitingAt(owner), eq(handInFiles.id, id)));
      return { status: 'saved' as const, ...(await mineOf(tx, owner, standing)) };
    }),
  );

export type ReadHandInFile =
  { status: 'found'; file: HandInFileBytes } | { status: StandingRefusal };

/** A file of the caller's own for this assignment, in any round, while the course is open to them. */
export async function readMyHandInFile(
  db: Database,
  { id, ...owner }: AttemptOwner & { id: string },
): Promise<ReadHandInFile> {
  const refused = refusalOf(await standingOf(db, owner));
  if (refused) {
    return { status: refused };
  }
  const asked = alias(attempts, 'asked');
  const { name, contentType, bytes } = handInFiles;
  const [file] = await db
    .select({ name, contentType, bytes })
    .from(handInFiles)
    .innerJoin(attempts, eq(attempts.id, handInFiles.attemptId))
    .innerJoin(asked, ofSameLesson(asked))
    .innerJoin(enrolments, eq(enrolments.id, asked.enrolmentId))
    .where(
      and(
        eq(handInFiles.id, id),
        eq(handInFiles.organisationId, owner.organisationId),
        eq(asked.id, owner.attemptId),
        eq(enrolments.userId, owner.userId),
      ),
    );
  return file ? { status: 'found', file } : { status: 'not_found' };
}
