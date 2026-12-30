import { randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { recordAudit, type AuditActor, type Transaction } from '../audit.js';
import { holdOpenCompany, requireNoMoveFinishing } from '../company-access.js';
import { holdCompanyStorage } from '../company-storage.js';
import { idOfTry } from '../made-by-try.js';
import { lessonFiles } from '../schema.js';
import { type Database } from '../sign-in.js';

export type LessonFileRow = typeof lessonFiles.$inferSelect;
export type LessonFileTypeName = NonNullable<LessonFileRow['contentType']>;

export interface NewLessonFile {
  fileName: string;
  byteSize: number;
}

/**
 * Holds the company last, as everywhere, and only then asks about a move: the check before a move
 * finishes holds it too. What is kept after that check would go with the empty company.
 */
async function holdRoom(tx: Transaction, organisationId: string, bytes: number): Promise<void> {
  await holdCompanyStorage(tx, organisationId, bytes);
  await requireNoMoveFinishing(tx, organisationId);
}

async function reserve(
  tx: Transaction,
  actor: AuditActor,
  { fileName, byteSize }: NewLessonFile,
  uploadAttemptId?: string,
): Promise<LessonFileRow> {
  // Held until the row is there: the next upload of the company counts this one too.
  await holdRoom(tx, actor.organisationId, byteSize);
  const id = randomUUID();
  const [file] = await tx
    .insert(lessonFiles)
    .values({
      id,
      uploadAttemptId,
      organisationId: actor.organisationId,
      uploadedBy: actor.type === 'scim_token' ? null : actor.id,
      storageKey: `lesson-files/${actor.organisationId}/${id}`,
      fileName,
      byteSize,
    })
    .returning();
  return file;
}

export const startLessonFile = (db: Database, actor: AuditActor, input: NewLessonFile) =>
  db.transaction((tx) => reserve(tx, actor, input));

/** Serialize only the reservation, never the transfer. A swept file's storage key is never reused. */
export const claimLessonUpload = (
  db: Database,
  actor: AuditActor,
  input: NewLessonFile,
  key: string,
) =>
  db.transaction(async (tx) => {
    const attempt = idOfTry('lesson-file-' + actor.type, actor, key);
    await holdOpenCompany(tx, actor.organisationId, 'no key update');
    await requireNoMoveFinishing(tx, actor.organisationId);
    const [row] = await tx
      .select()
      .from(lessonFiles)
      .where(
        and(
          eq(lessonFiles.organisationId, actor.organisationId),
          eq(lessonFiles.uploadAttemptId, attempt),
        ),
      );
    return row
      ? { row, replay: true }
      : { row: await reserve(tx, actor, input, attempt), replay: false };
  });

/** The whole file is stored and known for what it is. Undefined when the sweep has it already. */
export const finishLessonFile = (
  db: Database,
  actor: AuditActor,
  id: string,
  contentType: LessonFileTypeName,
): Promise<LessonFileRow | undefined> =>
  db.transaction(async (tx) => {
    // Before the row is held: the end of a move holds the company and then takes its files.
    await requireNoMoveFinishing(tx, actor.organisationId);
    const [file] = await tx
      .update(lessonFiles)
      .set({ state: 'ready', contentType, readyAt: sql`now()` })
      .where(and(eq(lessonFiles.id, id), eq(lessonFiles.state, 'storing')))
      .returning();
    // Its room is reserved. This finds a limit that was lowered since, and a company that closed.
    await holdRoom(tx, actor.organisationId, 0);
    if (file) {
      const details = { contentType };
      await recordAudit(tx, actor, { action: 'lesson_file.uploaded', targetId: id, details });
    }
    return file;
  });

export interface WhyDropped {
  /** It was no file we take, which is recorded. Otherwise the upload broke off. */
  refused: boolean;
  /** Storage did not say whether it kept the file, so the row waits a day to find it by. */
  mayAppear?: boolean;
}

/**
 * Hands an upload that will not be a lesson to the clean-up. False when it was not on its way any
 * more: a file that was kept stays, and what is in storage must stay with it.
 */
export const dropLessonFile = (
  db: Database,
  actor: AuditActor,
  id: string,
  { refused, mayAppear }: WhyDropped,
): Promise<boolean> =>
  db.transaction(async (tx) => {
    const dropped = await tx
      .update(lessonFiles)
      .set({ state: 'deleting', unusedSince: mayAppear ? sql`now()` : null })
      .where(and(eq(lessonFiles.id, id), eq(lessonFiles.state, 'storing')))
      .returning({ id: lessonFiles.id });
    if (refused && dropped.length > 0) {
      await recordAudit(tx, actor, { action: 'lesson_file.refused', targetId: id, details: {} });
    }
    return dropped.length > 0;
  });
