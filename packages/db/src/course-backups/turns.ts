import { and, eq, sql } from 'drizzle-orm';
import { openOrganisation } from '../company-access.js';
import { rowsOf } from '../courses/raw.js';
import { notDeleted } from '../courses/not-deleted.js';
import {
  type BACKUP_OUTCOMES,
  courseBackupChecks as checks,
  courseBackupSettings as settings,
  courses,
} from '../schema.js';
import { type Database } from '../sign-in.js';
import { isDue, NEXT_ROUND } from './due.js';

/** Starts the next round of each company whose time has come. */
export async function beginBackupRounds(db: Database): Promise<void> {
  await db
    .update(settings)
    .set({ roundAt: sql`now()` })
    .where(sql`${NEXT_ROUND} <= now()`);
}

export interface BackupTurn {
  courseId: string;
  organisationId: string;
}

/**
 * The next course that waits, of any company, the one longest without a turn first. It counts as
 * being made from here on, so a course that stops the server is not the first one again at once.
 */
export async function takeBackupTurn(db: Database): Promise<BackupTurn | undefined> {
  const [turn] = await rowsOf<BackupTurn>(
    db,
    sql`insert into ${checks} (course_id, organisation_id, checked_at, outcome)
        select ${courses.id}, ${courses.organisationId}, now(), 'making'
        from ${courses}
        join ${settings} on ${settings.organisationId} = ${courses.organisationId}
        left join ${checks} on ${checks.courseId} = ${courses.id}
        where ${notDeleted} and ${isDue} and ${openOrganisation(courses.organisationId)}
        order by ${checks.checkedAt} nulls first, ${courses.id}
        limit 1
        on conflict (course_id) do update set checked_at = now(), outcome = 'making'
          -- Another server may have taken it while this one looked.
          where ${checks.outcome} <> 'making' or ${checks.checkedAt} < now() - interval '1 minute'
        returning course_id::text as "courseId", organisation_id::text as "organisationId"`,
  );
  return turn;
}

/** What came of it. A course deleted for good since took its turn with it. */
export async function endBackupTurn(
  db: Database,
  { courseId, organisationId }: BackupTurn,
  outcome: Exclude<(typeof BACKUP_OUTCOMES)[number], 'making'>,
): Promise<void> {
  await db
    .update(checks)
    .set({ outcome, checkedAt: sql`now()` })
    .where(and(eq(checks.courseId, courseId), eq(checks.organisationId, organisationId)));
}
