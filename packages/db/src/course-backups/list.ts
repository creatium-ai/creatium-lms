import { and, desc, eq, sql } from 'drizzle-orm';
import { type AuditActor, recordAudit } from '../audit.js';
import { type EnrolmentKey } from '../courses/enrolment-page.js';
import { type Page, toPage } from '../courses/paging.js';
import { timeText } from '../courses/raw.js';
import { courseBackups as backups } from '../schema.js';
import { hasText } from '../search-text.js';
import { type Database } from '../sign-in.js';
import { isKept } from './files.js';

export interface CourseBackupRow {
  id: string;
  /** What the course was called then. */
  title: string;
  byteSize: number;
  createdAt: Date;
}

export interface CourseBackupFilter {
  organisationId: string;
  search?: string;
  after?: EnrolmentKey;
  limit: number;
}

const { id, title, byteSize, createdAt, courseId, storageKey } = backups;

/** The automatic course files a company has, the newest first. */
export async function listCourseBackups(
  db: Database,
  { organisationId, search, after, limit }: CourseBackupFilter,
): Promise<Page<CourseBackupRow, EnrolmentKey>> {
  const rows = await db
    .select({ id, title, byteSize, createdAt, at: timeText(sql`${createdAt}`) })
    .from(backups)
    .where(
      and(
        eq(backups.organisationId, organisationId),
        isKept,
        search ? hasText(title, search) : undefined,
        after
          ? sql`(${createdAt}, ${id}) < (${after.at}::timestamptz, ${after.id}::uuid)`
          : undefined,
      ),
    )
    .orderBy(desc(createdAt), desc(id))
    .limit(limit + 1);
  const page = toPage(rows, limit, ({ at, id: last }) => ({ at, id: last }));
  return { items: page.items.map(({ at: _at, ...row }) => row), next: page.next };
}

export type StoredCourseBackup = CourseBackupRow & { courseId: string; storageKey: string };

export async function findCourseBackup(
  db: Database,
  organisationId: string,
  backupId: string,
): Promise<StoredCourseBackup | undefined> {
  const [found] = await db
    .select({ id, title, byteSize, createdAt, courseId, storageKey })
    .from(backups)
    .where(and(eq(id, backupId), eq(backups.organisationId, organisationId), isKept));
  return found;
}

/** Someone takes the content of a course out of the LMS, as with its file made by hand. */
export const recordBackupDownload = (
  db: Database,
  actor: AuditActor,
  backup: Pick<StoredCourseBackup, 'courseId'>,
): Promise<void> =>
  db.transaction((tx) =>
    recordAudit(tx, actor, {
      action: 'course.backup_downloaded',
      targetId: backup.courseId,
      details: {},
    }),
  );
