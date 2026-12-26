import { randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { recordAudit, type AuditActor } from '../audit.js';
import { holdCompanyStorage } from '../company-storage.js';
import { lessonFiles } from '../schema.js';
import { type Database } from '../sign-in.js';

export type LessonFileRow = typeof lessonFiles.$inferSelect;
export type LessonFileTypeName = NonNullable<LessonFileRow['contentType']>;

export interface NewLessonFile {
  fileName: string;
  byteSize: number;
}

/** Writes the row before storage hears of the file, so every stored file has had a row. */
export const startLessonFile = (
  db: Database,
  actor: AuditActor,
  { fileName, byteSize }: NewLessonFile,
): Promise<LessonFileRow> =>
  db.transaction(async (tx) => {
    // Held until the row is there: the next upload of the company counts this one too.
    await holdCompanyStorage(tx, actor.organisationId, byteSize);
    const id = randomUUID();
    const [file] = await tx
      .insert(lessonFiles)
      .values({
        id,
        organisationId: actor.organisationId,
        uploadedBy: actor.type === 'scim_token' ? null : actor.id,
        storageKey: `lesson-files/${actor.organisationId}/${id}`,
        fileName,
        byteSize,
      })
      .returning();
    return file;
  });

/** The whole file is stored and known for what it is. Undefined when the sweep has it already. */
export const finishLessonFile = (
  db: Database,
  actor: AuditActor,
  id: string,
  contentType: LessonFileTypeName,
): Promise<LessonFileRow | undefined> =>
  db.transaction(async (tx) => {
    const [file] = await tx
      .update(lessonFiles)
      .set({ state: 'ready', contentType, readyAt: sql`now()` })
      .where(and(eq(lessonFiles.id, id), eq(lessonFiles.state, 'storing')))
      .returning();
    // Its room is reserved. This finds a limit that was lowered since, and a company that closed.
    // The company is held last, as everywhere.
    await holdCompanyStorage(tx, actor.organisationId, 0);
    if (file) {
      const details = { contentType };
      await recordAudit(tx, actor, { action: 'lesson_file.uploaded', targetId: id, details });
    }
    return file;
  });

/**
 * Hands an upload that will not be a lesson to the clean-up. `refused`: it was no file we take,
 * which is recorded. Otherwise it broke off. False when it was not on its way any more: a file that
 * was kept stays, and what is in storage must stay with it.
 */
export const dropLessonFile = (
  db: Database,
  actor: AuditActor,
  id: string,
  { refused }: { refused: boolean },
): Promise<boolean> =>
  db.transaction(async (tx) => {
    const dropped = await tx
      .update(lessonFiles)
      .set({ state: 'deleting' })
      .where(and(eq(lessonFiles.id, id), eq(lessonFiles.state, 'storing')))
      .returning({ id: lessonFiles.id });
    if (refused && dropped.length > 0) {
      await recordAudit(tx, actor, { action: 'lesson_file.refused', targetId: id, details: {} });
    }
    return dropped.length > 0;
  });
