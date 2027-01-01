import { randomUUID } from 'node:crypto';
import { and, desc, eq, inArray, isNotNull, isNull, lt, or, sql } from 'drizzle-orm';
import { holdOpenCompany, openOrganisation } from '../company-access.js';
import { checkCompanyStorage, holdCompanyStorage } from '../company-storage.js';
import { courseBackups as backups, courseBackupSettings as settings } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type BackupTurn } from './turns.js';

/** A file that is whole, and that no newer one replaces. */
export const isKept = and(isNotNull(backups.readyAt), isNull(backups.replacedAt));

/** Where the automatic files are in storage. Nothing else is ever put here. */
export const COURSE_BACKUP_PLACE = 'course-backups';

export interface StartedBackup extends BackupTurn {
  id: string;
  storageKey: string;
}

/** Written down before its first byte, so that whatever happens to it can be cleaned up. */
export async function beginBackup(
  db: Database,
  { courseId, organisationId }: BackupTurn,
  title: string,
): Promise<StartedBackup> {
  const id = randomUUID();
  const storageKey = `${COURSE_BACKUP_PLACE}/${organisationId}/${id}`;
  await db.insert(backups).values({ id, organisationId, courseId, title, storageKey });
  return { id, organisationId, courseId, storageKey };
}

const ofCourse = ({ courseId, organisationId }: BackupTurn) =>
  and(eq(backups.organisationId, organisationId), eq(backups.courseId, courseId), isKept);

/** Whether what is in the newest file of the course is this. */
export async function isSameBackup(
  db: Database,
  turn: BackupTurn,
  digest: string,
): Promise<boolean> {
  const [newest] = await db
    .select({ digest: backups.digest })
    .from(backups)
    .where(ofCourse(turn))
    .orderBy(desc(backups.createdAt), desc(backups.id))
    .limit(1);
  return newest?.digest === digest;
}

/** The files of a course after its newest `keep`, which a newer one leaves no place for. */
const olderThan = (db: Database, turn: BackupTurn, keep: number) =>
  db
    .select({ id: backups.id, byteSize: backups.byteSize })
    .from(backups)
    .where(ofCourse(turn))
    .orderBy(desc(backups.createdAt), desc(backups.id))
    .offset(keep);

/** Before a file is made. What it replaces makes room for it. Throws when there is none. */
export async function checkBackupRoom(db: Database, turn: BackupTurn): Promise<void> {
  const { organisationId } = turn;
  const [chosen] = await db
    .select({ keep: settings.keep })
    .from(settings)
    .where(eq(settings.organisationId, organisationId));
  const replaced = chosen ? await olderThan(db, turn, chosen.keep - 1) : [];
  const freed = replaced.reduce((sum, { byteSize }) => sum + byteSize, 0);
  await checkCompanyStorage(db, organisationId, 1 - freed);
}

/**
 * Keeps the file, and lets it replace the oldest ones above the number the company chose. They are
 * automatic ones of this course only. Throws when the company has no room, and then none is
 * replaced. False when the company turned this off meanwhile.
 */
export const keepBackup = (
  db: Database,
  { id, ...turn }: StartedBackup,
  { digest, byteSize }: { digest: string; byteSize: number },
): Promise<boolean> =>
  db.transaction(async (tx) => {
    const { organisationId } = turn;
    await holdOpenCompany(tx, organisationId, 'no key update');
    const [chosen] = await tx
      .select({ keep: settings.keep })
      .from(settings)
      .where(eq(settings.organisationId, organisationId));
    if (!chosen) {
      return false;
    }
    await tx
      .update(backups)
      .set({ digest, byteSize, readyAt: sql`now()` })
      .where(and(eq(backups.id, id), eq(backups.organisationId, organisationId)));
    const older = await olderThan(tx, turn, chosen.keep);
    await tx
      .update(backups)
      .set({ replacedAt: sql`now()` })
      .where(
        inArray(
          backups.id,
          older.map((file) => file.id),
        ),
      );
    // It is counted by now, and those it replaces no longer are.
    await holdCompanyStorage(tx, organisationId, 0);
    return true;
  });

/** Files to remove from storage: replaced ones, and ones that were never finished. */
export const backupLeftovers = (db: Database) =>
  db
    .select({
      id: backups.id,
      organisationId: backups.organisationId,
      storageKey: backups.storageKey,
    })
    .from(backups)
    .where(
      and(
        openOrganisation(backups.organisationId),
        or(
          isNotNull(backups.replacedAt),
          and(isNull(backups.readyAt), lt(backups.createdAt, sql`now() - interval '1 day'`)),
        ),
      ),
    )
    .orderBy(backups.createdAt)
    .limit(100);

/** Forgets a file whose bytes are gone. One that is kept is never forgotten. */
export async function forgetBackup(
  db: Database,
  { id, organisationId }: Pick<StartedBackup, 'id' | 'organisationId'>,
): Promise<void> {
  await db
    .delete(backups)
    .where(
      and(
        eq(backups.id, id),
        eq(backups.organisationId, organisationId),
        or(isNull(backups.readyAt), isNotNull(backups.replacedAt)),
      ),
    );
}
